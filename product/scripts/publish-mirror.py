"""Stage an atomic, public, assets-only APK mirror; never handles Android signing keys."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from urllib.request import Request, urlopen

ORIGIN = "https://updates.apexdaishi.xyz"
REPO = "rainy256/qidongapp"
APK = "qidongapp.apk"
FIRST = "v0.2.2"
FIRST_SHA = "72d707b33810c10cdc7d41d2c851cb611fce834a50faea8887b45bd3ae697120"
SIGNER = "0eb7bd48d31a56038151eee1d611e0f7cf25f1ff406d1e095c350de6a237aee2"
ROOT = Path(__file__).resolve().parents[2]
LIMIT = 25 * 1024 * 1024  # Workers Static Assets hard limit per file
INDEX_LIMIT = 2 * 1024 * 1024
HEADERS = """\
/latest.json
  Cache-Control: no-store
/archive.json
  Cache-Control: no-store
/releases/*
  Content-Type: application/vnd.android.package-archive
  Content-Disposition: attachment; filename="qidongapp.apk"
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
"""


def require(check, why):
    if not check:
        raise ValueError(why)


def code(tag):
    m = re.fullmatch(r"v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)", tag, flags=re.ASCII)
    require(m, "Invalid release tag")
    a, b, c = map(int, m.groups())
    require(a <= 2000 and b <= 999 and c <= 999, "Version code outside client range")
    return a * 1000000 + b * 1000 + c


def capture(*args):
    return subprocess.check_output(args, cwd=ROOT, text=True).strip()


def api(subpath):
    return json.loads(capture("gh", "api", f"repos/{REPO}/" + subpath))


def accepted_digest(tag):
    code(tag)
    record = json.loads(capture("git", "show", f"refs/tags/{tag}:product/RELEASE_CANDIDATE.json"))
    require(record["tag"] == tag and re.fullmatch(r"[a-f0-9]{64}", record["apk_sha256"]), "No pinned digest for " + tag)
    if tag == FIRST:
        require(record["apk_sha256"] == FIRST_SHA, "Bootstrap digest changed")
    return record["apk_sha256"]


def formal_release(meta, tag):
    require(meta.get("draft") is False and meta.get("prerelease") is False and meta.get("tag_name") == tag,
            "Not a formal GitHub release: " + tag)
    matches = [item for item in meta["assets"] if item["name"] == APK]
    require(len(matches) == 1 and matches[0]["browser_download_url"] ==
            f"https://github.com/{REPO}/releases/download/{tag}/{APK}", "Missing official APK on " + tag)
    return matches[0]


def read_public(path, limit):
    url = ORIGIN + path
    with urlopen(Request(url, headers={"User-Agent": "qidong-mirror-verifier/1", "Cache-Control": "no-cache"}), timeout=45) as response:
        require(response.status == 200 and response.geturl() == url, "Refusing redirected/unavailable first-party asset")
        data = response.read(limit + 1)
        require(len(data) <= limit, "Oversized first-party response")
        return data


def metadata(tag, digest, size):
    require(re.fullmatch(r"[a-f0-9]{64}", digest) and 0 < size <= LIMIT, "Invalid asset hash/length")
    return {"schema": 1, "version": tag[1:], "versionCode": code(tag), "sha256": digest, "size": size}


def check_identity(target, tag):
    sdk = Path(os.environ["ANDROID_HOME"]) / "build-tools" / "35.0.0"
    listing = capture(str(sdk / "aapt"), "dump", "badging", str(target))
    match = re.search(r"^package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'", listing, re.M)
    require(match and match[1] == "com.rainy256.qidongapp" and int(match[2]) == code(tag) and match[3] == tag[1:],
            "APK package/version mismatch: " + tag)
    certs = capture(str(sdk / "apksigner"), "verify", "--print-certs", str(target))
    fingerprints = re.findall(r"^Signer #\d+ certificate SHA-256 digest: ([a-f0-9A-F]{64})$", certs, re.M)
    require([v.lower() for v in fingerprints] == [SIGNER], "APK signing certificate mismatch: " + tag)


def checked_copy(src, output, tag, expected):
    size = src.stat().st_size
    require(0 < size <= LIMIT, "APK too large for Workers Static Assets")
    digest = hashlib.sha256(src.read_bytes()).hexdigest()
    require(digest == expected, "Accepted APK digest mismatch: " + tag)
    dest = output / "releases" / tag / APK
    dest.parent.mkdir(parents=True)
    shutil.copyfile(src, dest)
    return metadata(tag, digest, size)


def write_json(path, obj):
    path.write_text(json.dumps(obj, separators=(",", ":")) + "\n", encoding="ascii")


def make_index(records):
    return {"schema": 1, "releases": records}


def validate_existing(old, new):
    require(isinstance(old, dict) and old.get("schema") == 1 and isinstance(old.get("releases"), list) and old["releases"],
            "No valid live archive index; do not reset it during release")
    known = {r["version"]: r for r in new}
    require(all(known.get(r["version"]) == r for r in old["releases"]), "A retained version is missing or has changed")


def finish(output, records):
    (output / "_headers").write_text(HEADERS, encoding="ascii")
    write_json(output / "archive.json", make_index(records))
    # All APKs have been verified. Static Assets publishes this entire directory atomically.
    write_json(output / "latest.json", records[-1])


def fresh_dir(output):
    output.mkdir(parents=True, exist_ok=True)
    require(not any(output.iterdir()), "Output directory must be empty")


def bootstrap(output, src):
    fresh_dir(output)
    # Only these EXACT previously released bytes may bypass a local Android SDK.
    # A fresh installation is not rebuilt or re-signed. Never use this on a populated mirror.
    finish(output, [checked_copy(src, output, FIRST, FIRST_SHA)])


def latest_tag():
    cur = api("releases/latest")
    tag = cur["tag_name"]
    require(code(tag) >= code(FIRST), "Latest GitHub release predates mirror baseline")
    formal_release(cur, tag)
    return tag


def sync(output):
    fresh_dir(output)
    latest = latest_tag()
    old = json.loads(read_public("/archive.json", INDEX_LIMIT))
    require(isinstance(old, dict) and isinstance(old.get("releases"), list) and old["releases"],
            "Missing or invalid live archive; bootstrap once before automatic publishing")
    # Full-history checkout includes formal tags, not ephemeral signed candidates. A tag lacking an
    # accepted GitHub release must fail closed instead of disappearing from the rebuilt mirror.
    tags = set()
    for tag in capture("git", "tag", "--list", "v*").splitlines():
        if re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", tag) and code(FIRST) <= code(tag) <= code(latest):
            tags.add(tag)
    require(FIRST in tags and latest in tags, "Release tags missing from checkout")
    records = []
    for tag in sorted(tags, key=code):
        asset = formal_release(api("releases/tags/" + tag), tag)
        digest = accepted_digest(tag)
        require(type(asset["size"]) is int and 0 < asset["size"] <= LIMIT, "Unsuitable GitHub asset size")
        if asset.get("digest"):
            require(asset["digest"] == "sha256:" + digest, "GitHub artifact differs from accepted bytes")
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(("gh", "release", "download", tag, "--repo", REPO, "--pattern", APK, "--dir", tmp), check=True)
            src = Path(tmp) / APK
            require(src.stat().st_size == asset["size"], "Incomplete GitHub APK")
            record = checked_copy(src, output, tag, digest)
            check_identity(src, tag)
            records.append(record)
    validate_existing(old, records)
    require(latest_tag() == latest, "A newer release appeared during staging; rerun mirror")
    finish(output, records)


def verify_live(output):
    expected = json.loads((output / "latest.json").read_bytes())
    require(json.loads(read_public("/latest.json", 4096)) == expected, "Published version pointer mismatch")
    index = json.loads((output / "archive.json").read_bytes())
    require(json.loads(read_public("/archive.json", INDEX_LIMIT)) == index, "Published archive index mismatch")
    # Recheck the new public download, not just its manifest/HEAD metadata.
    path = "/releases/v" + expected["version"] + "/" + APK
    raw = read_public(path, LIMIT)
    require(len(raw) == expected["size"] and hashlib.sha256(raw).hexdigest() == expected["sha256"],
            "Public mirror does not serve the accepted APK")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("action", choices=["bootstrap", "sync", "verify-live", "assert-latest"])
    p.add_argument("--site", type=Path, default=ROOT / "product/updates/site")
    p.add_argument("--apk", type=Path, help="Bootstrap only: already signed, exact v0.2.2 release")
    args = p.parse_args()
    if args.action == "bootstrap":
        if not args.apk:
            p.error("--apk is required to bootstrap")
        bootstrap(args.site, args.apk)
    elif args.action == "sync":
        sync(args.site)
    elif args.action == "assert-latest":
        require("v" + json.loads((args.site / "latest.json").read_bytes())["version"] == latest_tag(),
                "Refusing to publish a stale version pointer")
    else:
        verify_live(args.site)
