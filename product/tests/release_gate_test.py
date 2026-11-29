"""Exercise the production gate using real Git and synthetic APK/Actions data."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "release-gate.py"
spec = importlib.util.spec_from_file_location("release_gate", SCRIPT)
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

REPOSITORY = "example/qidongapp"
RUN_ID = 42
TAG = "v0.1.12"
PREVIOUS_TAG = "v0.1.11"
CERTIFICATE = "a" * 64


class ReleaseGateTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix="test-release-")
        self.addCleanup(temporary.cleanup)
        base = Path(temporary.name)
        self.repo, self.output = base / "source", base / "output"
        self.candidate, self.previous = base / "candidate", base / "previous"
        for directory in (self.repo / "product", self.candidate, self.previous):
            directory.mkdir(parents=True)
        self.git("init", "-q")
        self.git("config", "user.email", "tests@example.invalid")
        self.git("config", "user.name", "Release gate test")
        (self.repo / gate.CANDIDATE_VERSION).write_text(TAG + "\n")
        (self.repo / "product/RELEASE_VERSION").write_text(PREVIOUS_TAG + "\n")
        candidate_commit = self.commit()
        self.pack(self.previous, versionName="0.1.11", versionCode=1011)
        self.record = {
            "tag": TAG,
            "candidate_run_id": RUN_ID,
            "apk_sha256": self.pack(self.candidate),
        }
        self.write_record(commit=False)
        (self.repo / "product/RELEASE_VERSION").write_text(TAG + "\n")
        (self.repo / "docs").mkdir()
        (self.repo / "docs/maintenance.md").write_text("Document-only update.\n")
        self.commit()

        self.run_metadata = {
            "id": RUN_ID,
            "path": gate.WORKFLOW + "@main",
            "head_branch": "main",
            "head_repository": {"full_name": REPOSITORY},
            "head_sha": candidate_commit,
            "event": "push",
            "status": "completed",
            "conclusion": "success",
        }
        self.previous_tag = PREVIOUS_TAG
        self.calls = []
        fake_tools = base / "android/build-tools/35.0.0"
        fake_tools.mkdir(parents=True)
        stub = """#!/usr/bin/env python3
import json, sys
from pathlib import Path
apk = json.loads(Path(sys.argv[-1]).read_text())
if Path(sys.argv[0]).name == "aapt":
    print("package: name='{name}' versionCode='{versionCode}' versionName='{versionName}'".format(**apk))
else:
    print("Signer #1 certificate SHA-256 digest:", apk["signer"])
"""
        for name in ("aapt", "apksigner"):
            exe = fake_tools / name
            exe.write_text(stub)
            exe.chmod(0o755)
        for replacement in (
            patch.dict(os.environ, {"ANDROID_HOME": str(base / "android")}),
            patch.object(gate, "gh_data", self.gh_data),
            patch.object(gate, "gh", self.gh),
        ):
            replacement.start()
            self.addCleanup(replacement.stop)

    def git(self, *args):
        return subprocess.check_output(("git", *args), cwd=self.repo, text=True).strip()

    def commit(self):
        self.git("add", ".")
        self.git("commit", "-qm", "Synthetic test commit")
        return self.git("rev-parse", "HEAD")

    def write_record(self, commit=True):
        (self.repo / gate.ACCEPTANCE).write_text(json.dumps(self.record))
        if commit:
            self.commit()

    def pack(self, directory, **overrides):
        metadata = {"name": "com.rainy256.qidongapp", "versionCode": 1012, "versionName": "0.1.12", "signer": CERTIFICATE}
        payload = json.dumps({**metadata, **overrides}).encode()
        digest = hashlib.sha256(payload).hexdigest()
        (directory / gate.APK).write_bytes(payload)
        (directory / gate.CHECKSUM).write_text(f"{digest}  {gate.APK}\n")
        return digest

    def gh_data(self, path):
        if path == f"repos/{REPOSITORY}/actions/runs/{RUN_ID}":
            return self.run_metadata
        if path == f"repos/{REPOSITORY}/releases/latest":
            return {"tag_name": self.previous_tag}
        self.fail(f"Unexpected GitHub API request: {path}")

    def gh(self, *args):
        self.calls.append(args[:2])
        if args[:2] == ("run", "download"):
            self.assertEqual(args[2:-1], (RUN_ID, "--repo", REPOSITORY, "--name", gate.ARTIFACT, "--dir"))
            src = self.candidate
        elif args[:2] == ("release", "download"):
            self.assertEqual(args[2:-1], (PREVIOUS_TAG, "--repo", REPOSITORY, "--pattern", gate.APK, "--pattern", gate.CHECKSUM, "--dir"))
            src = self.previous
        else:
            self.fail(f"The gate should never use GitHub to publish: {args}")
        shutil.copytree(src, args[-1])

    def stage(self):
        gate.stage_release(self.repo, REPOSITORY, TAG, self.output)

    def assert_blocked(self, error=gate.GateError, description=None):
        with self.assertRaisesRegex(error, description) if description else self.assertRaises(error):
            self.stage()
        self.assertFalse(self.output.exists())

    def test_stages_exact_candidate_not_the_zip_or_previous_apk(self):
        self.stage()
        self.assertEqual((self.output / gate.APK).read_bytes(), (self.candidate / gate.APK).read_bytes())
        self.assertEqual(gate.verify_checksum(self.output), self.record["apk_sha256"])
        self.assertEqual(self.calls, [("run", "download"), ("release", "download")])

    def test_requires_explicit_acceptance(self):
        (self.repo / gate.ACCEPTANCE).unlink()
        self.assert_blocked(description="Missing product/RELEASE_CANDIDATE.json")
        self.assertEqual(self.calls, [])

    def test_rejects_untrusted_candidate_runs_before_download(self):
        for field, value in {
            "conclusion": "failure",
            "path": ".github/workflows/android-probe.yml",
            "head_branch": "feature",
            "head_repository": {"full_name": "other/qidongapp"},
            "event": "pull_request",
        }.items():
            with self.subTest(field=field), patch.dict(self.run_metadata, {field: value}):
                self.assert_blocked(description="successful signed candidate")
        self.assertEqual(self.calls, [])

    def test_blocks_candidate_for_different_version(self):
        self.record["tag"] = "v0.1.13"
        self.write_record()
        with self.assertRaisesRegex(gate.GateError, "not built for the requested release version"):
            gate.stage_release(self.repo, REPOSITORY, "v0.1.13", self.output)
        self.assertFalse(self.output.exists())
        self.assertEqual(self.calls, [])

    def test_blocks_republishing_latest_version(self):
        self.previous_tag = TAG
        self.assert_blocked(description="distinct previous formal release")
        self.assertEqual(self.calls, [])

    def test_blocks_changed_build_inputs(self):
        (self.repo / "product/code.txt").write_text("New source after device acceptance.")
        self.commit()
        self.assert_blocked(description="Build inputs changed")
        self.assertEqual(self.calls, [])

    def test_rejects_apk_not_matching_explicit_acceptance_even_with_a_valid_checksum(self):
        self.pack(self.candidate, versionCode=9999)
        self.assert_blocked(description="differs from the accepted")
        self.assertEqual(self.calls, [("run", "download")])

    def test_requires_unexpired_downloadable_artifact(self):
        with patch.object(gate, "gh", side_effect=subprocess.CalledProcessError(1, ["gh", "run", "download"])):
            self.assert_blocked(subprocess.CalledProcessError)

    def test_blocks_corrupt_previous_apk(self):
        (self.previous / gate.APK).write_bytes(b"broken synthetic archive")
        self.assert_blocked(description="does not match its included SHA-256")

    def test_blocks_wrong_package_even_if_explicitly_accepted(self):
        self.record["apk_sha256"] = self.pack(self.candidate, name="example.wrong")
        self.write_record()
        self.assert_blocked(subprocess.CalledProcessError)

    def test_blocks_non_increasing_version_even_if_explicitly_accepted(self):
        self.record["apk_sha256"] = self.pack(self.candidate, versionCode=1011)
        self.write_record()
        self.assert_blocked(subprocess.CalledProcessError)

    def test_blocks_wrong_version_name_even_if_explicitly_accepted(self):
        self.record["apk_sha256"] = self.pack(self.candidate, versionName="0.1.99")
        self.write_record()
        self.assert_blocked(subprocess.CalledProcessError)

    def test_blocks_wrong_signer_even_if_explicitly_accepted(self):
        self.record["apk_sha256"] = self.pack(self.candidate, signer="b" * 64)
        self.write_record()
        self.assert_blocked(subprocess.CalledProcessError)


class ReleaseTagTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix="test-release-tag-")
        self.addCleanup(directory.cleanup)
        base = Path(directory.name)
        self.repo, self.remote = base / "source", base / "remote.git"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("init", "-q", "--bare", str(self.remote))
        self.git("remote", "add", "origin", str(self.remote))
        self.git("config", "user.email", "tests@example.invalid")
        self.git("config", "user.name", "Release tag test")
        self.git("commit", "--allow-empty", "-qm", "Old commit")
        self.old_commit = self.git("rev-parse", "HEAD")
        self.git("commit", "--allow-empty", "-qm", "Release commit")
        self.release_commit = self.git("rev-parse", "HEAD")

    def git(self, *args):
        return subprocess.check_output(("git", *args), cwd=self.repo, text=True).strip()

    def push_annotated_tag(self, commit):
        self.git("tag", "-a", TAG, commit, "-m", "Synthetic annotated release")
        self.git("push", "--quiet", "origin", f"refs/tags/{TAG}")

    def test_creates_exact_lightweight_tag_then_allows_rerun(self):
        for _ in range(2):
            gate.pin_release_tag(self.repo, TAG, self.release_commit)
        self.assertEqual(gate.remote_tag_commit(self.repo, TAG), self.release_commit)

    def test_accepts_annotated_tag_if_peeled_commit_matches(self):
        self.push_annotated_tag(self.release_commit)
        raw_tag = self.git("rev-parse", f"refs/tags/{TAG}")
        self.assertNotEqual(raw_tag, self.release_commit)
        gate.pin_release_tag(self.repo, TAG, self.release_commit)
        self.assertEqual(gate.remote_tag_commit(self.repo, TAG), self.release_commit)

    def test_refuses_wrong_annotated_tag(self):
        self.push_annotated_tag(self.old_commit)
        with self.assertRaisesRegex(gate.GateError, "Remote tag"):
            gate.pin_release_tag(self.repo, TAG, self.release_commit)
        self.assertEqual(gate.remote_tag_commit(self.repo, TAG), self.old_commit)

    def test_never_overwrites_tag_created_concurrently(self):
        self.push_annotated_tag(self.old_commit)
        lookup = gate.remote_tag_commit
        with patch.object(gate, "remote_tag_commit", side_effect=[None, lookup(self.repo, TAG)]):
            with self.assertRaisesRegex(gate.GateError, "Remote tag"):
                gate.pin_release_tag(self.repo, TAG, self.release_commit)
        self.assertEqual(lookup(self.repo, TAG), self.old_commit)


if __name__ == "__main__":
    unittest.main()
