"""Stage an accepted APK or pin the release tag before publication."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

APK = "qidongapp.apk"
CHECKSUM = f"{APK}.sha256"
ACCEPTANCE = "product/RELEASE_CANDIDATE.json"
CANDIDATE_VERSION = "product/CANDIDATE_VERSION"
ARTIFACT = "qidongapp-signed-acceptance"
WORKFLOW = ".github/workflows/android-candidate.yml"
ROOT = Path(__file__).resolve().parents[2]
VERSION = re.compile(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
SHA256 = re.compile(r"[0-9a-f]{64}")
COMMIT = re.compile(r"[0-9a-f]{40}")


class GateError(Exception):
    pass


def acceptance(root, tag):
    path = root / ACCEPTANCE
    if not path.is_file():
        raise GateError(f"Missing {ACCEPTANCE}; pin the tested candidate run and APK SHA-256 before release.")
    record = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(record, dict) or set(record) != {"tag", "candidate_run_id", "apk_sha256"}:
        raise GateError(f"{ACCEPTANCE} must contain tag, candidate_run_id and apk_sha256.")
    if record["tag"] != tag:
        raise GateError("Candidate acceptance record does not match the requested version.")
    run_id, digest = record["candidate_run_id"], record["apk_sha256"]
    if type(run_id) is not int or run_id <= 0 or not isinstance(digest, str) or not SHA256.fullmatch(digest):
        raise GateError("Candidate run ID or APK SHA-256 is invalid.")
    return run_id, digest


def capture(*command, cwd=None):
    return subprocess.check_output(command, cwd=cwd, text=True)


def gh_data(path):
    return json.loads(capture("gh", "api", path))


def gh(*args):
    subprocess.run(("gh", *map(str, args)), check=True)


def verify_candidate_run(data, repo, run_id):
    if not isinstance(data, dict):
        raise GateError("Could not read candidate run metadata.")
    path, head, source = data.get("path"), data.get("head_sha"), data.get("head_repository")
    if not (
        data.get("id") == run_id
        and isinstance(path, str) and path.split("@", 1)[0] == WORKFLOW
        and data.get("event") in ("push", "workflow_dispatch")
        and data.get("head_branch") == "main"
        and isinstance(source, dict) and source.get("full_name") == repo
        and data.get("status") == "completed"
        and data.get("conclusion") == "success"
        and isinstance(head, str) and COMMIT.fullmatch(head)
    ):
        raise GateError("The chosen run must be a successful signed candidate from this repository's main branch.")
    return head


def verify_sources(root, candidate, tag):
    relation = subprocess.run(("git", "merge-base", "--is-ancestor", candidate, "HEAD"), cwd=root)
    if relation.returncode != 0:
        raise GateError("The candidate commit is not in the release commit's history.")
    if capture("git", "show", f"{candidate}:{CANDIDATE_VERSION}", cwd=root).strip() != tag:
        raise GateError("The candidate was not built for the requested release version.")
    paths = capture("git", "diff", "--name-only", "--no-renames", "-z", candidate, "HEAD", "--", cwd=root).split("\0")
    allowed = {ACCEPTANCE, "product/RELEASE_VERSION", "README.md"}
    if any(path and path not in allowed and not path.startswith("docs/") for path in paths):
        raise GateError("Build inputs changed after the candidate was built; build and test a new candidate.")


def verify_checksum(directory):
    line = (directory / CHECKSUM).read_text(encoding="ascii")
    match = re.fullmatch(r"([0-9a-f]{64})  qidongapp\.apk\n?", line)
    if not match:
        raise GateError("The included APK checksum has an invalid format.")
    actual = hashlib.sha256((directory / APK).read_bytes()).hexdigest()
    if actual != match[1]:
        raise GateError("The APK does not match its included SHA-256.")
    return actual


def stage_release(root, repo, tag, output):
    if not VERSION.fullmatch(tag):
        raise GateError("Expected a release tag in vX.Y.Z format.")
    run_id, accepted_digest = acceptance(root, tag)
    candidate = verify_candidate_run(gh_data(f"repos/{repo}/actions/runs/{run_id}"), repo, run_id)
    verify_sources(root, candidate, tag)

    latest = gh_data(f"repos/{repo}/releases/latest")
    previous = latest.get("tag_name") if isinstance(latest, dict) else None
    if not isinstance(previous, str) or not VERSION.fullmatch(previous) or previous == tag:
        raise GateError("Could not determine a distinct previous formal release for the upgrade check.")

    with tempfile.TemporaryDirectory(prefix="qidong-release-") as tmp:
        previous_dir, candidate_dir = Path(tmp) / "previous", Path(tmp) / "candidate"
        gh("run", "download", run_id, "--repo", repo, "--name", ARTIFACT, "--dir", candidate_dir)
        if verify_checksum(candidate_dir) != accepted_digest:
            raise GateError("The candidate APK differs from the accepted SHA-256.")
        gh("release", "download", previous, "--repo", repo, "--pattern", APK, "--pattern", CHECKSUM, "--dir", previous_dir)
        verify_checksum(previous_dir)
        subprocess.run(
            [sys.executable, str(Path(__file__).with_name("verify-upgrade.py")), str(previous_dir / APK), str(candidate_dir / APK)],
            env={**os.environ, "VITE_APP_VERSION": tag.removeprefix("v")},
            check=True,
        )
        output.mkdir(parents=True)
        for name in (APK, CHECKSUM):
            shutil.copyfile(candidate_dir / name, output / name)
    print(f"Accepted candidate run {run_id}; APK SHA-256 {accepted_digest}.")


def remote_tag_commit(root, tag):
    ref = f"refs/tags/{tag}"
    peeled = ref + "^{}"
    rows = capture("git", "ls-remote", "--tags", "origin", ref, peeled, cwd=root)
    refs = {name: object_id for object_id, name in (row.split("\t", 1) for row in rows.splitlines())}
    return refs.get(peeled, refs.get(ref))


def pin_release_tag(root, tag, expected_commit):
    if not VERSION.fullmatch(tag) or not COMMIT.fullmatch(expected_commit):
        raise GateError("Refusing to pin an invalid tag or release commit.")
    if capture("git", "rev-parse", "HEAD", cwd=root).strip() != expected_commit:
        raise GateError("Release commit no longer matches the checked-out source.")
    actual = remote_tag_commit(root, tag)
    if actual is None:
        # No force: a concurrent creator must not have its tag overwritten.
        # Re-read after either success or rejection to handle same-commit reruns.
        ref = f"refs/tags/{tag}"
        subprocess.run(("git", "-c", "push.followTags=false", "push", "origin", f"{expected_commit}:{ref}"), cwd=root)
        actual = remote_tag_commit(root, tag)
    if actual != expected_commit:
        raise GateError(f"Remote tag {tag} does not resolve to the verified release commit.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", required=True)
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--output", type=Path)
    action.add_argument("--pin-tag-to", metavar="COMMIT")
    args = parser.parse_args()
    try:
        if args.pin_tag_to is not None:
            pin_release_tag(ROOT, args.tag, args.pin_tag_to)
        else:
            stage_release(ROOT, os.environ["GITHUB_REPOSITORY"], args.tag, args.output)
    except (GateError, OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        raise SystemExit(f"Release blocked: {error}") from error
