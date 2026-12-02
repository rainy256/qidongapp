"""Offline mirror tests; never deploy or call GitHub."""
from pathlib import Path
import hashlib
import importlib.util
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("mirror", Path(__file__).parents[1] / "scripts/publish-mirror.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class MirrorTest(unittest.TestCase):
    def test_copy_before_manifest(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            src = root / "signed.apk"
            src.write_bytes(b"verified bytes")
            site = root / "site"
            m.fresh_dir(site)
            sha = hashlib.sha256(src.read_bytes()).hexdigest()
            with self.assertRaises(ValueError):
                m.checked_copy(src, site, "v0.2.3", "0" * 64)
            self.assertFalse((site / "latest.json").exists())
            r = m.checked_copy(src, site, "v0.2.3", sha)
            m.finish(site, [r])
            self.assertEqual((site / "releases/v0.2.3/qidongapp.apk").read_bytes(), src.read_bytes())
            self.assertEqual(m.json.loads((site / "latest.json").read_bytes()), dict(schema=1,version="0.2.3",versionCode=2003,sha256=sha,size=len(src.read_bytes())))
            self.assertEqual(m.json.loads((site / "archive.json").read_bytes())["releases"], [r])
            with self.assertRaises(ValueError):
                m.fresh_dir(site)

    def test_retained_file_is_immutable(self):
        old = m.metadata("v0.2.2", m.FIRST_SHA, 3915123)
        new = m.metadata("v0.2.3", "e" * 64, 500)
        m.validate_existing(m.make_index([old]), [old,new])
        for changed in [[],[new],[dict(old, size=1),new],[dict(old,sha256="a"*64),new]]:
            with self.assertRaises(ValueError):
                m.validate_existing(m.make_index([old]), changed)
        for bad in [None,{},dict(schema=1,releases=[])]:
            with self.assertRaises(ValueError):
                m.validate_existing(bad,[old])

    def test_formal_only(self):
        tag = "v0.2.3"
        ok = dict(tag_name=tag,draft=False,prerelease=False,assets=[
            dict(name=m.APK,browser_download_url=f"https://github.com/{m.REPO}/releases/download/{tag}/{m.APK}")])
        self.assertEqual(m.formal_release(ok,tag)["name"],m.APK)
        for bad in [dict(ok,draft=True),dict(ok,prerelease=True),dict(ok,assets=[]),dict(ok,tag_name="v0.2.2"),
                    dict(ok,assets=[dict(ok["assets"][0],browser_download_url="https://example.invalid")])]:
            with self.assertRaises(ValueError):
                m.formal_release(bad,tag)
        for bad in ["v00.2.2","0.2.2","v0.2.2-beta","v0.2.1000","v2001.0.0","v0.2.3\n"]:
            with self.assertRaises(ValueError):
                m.code(bad)

    def test_failed_seed_never_exposes_pointer_or_accepts_unverified_input(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            src = root/"bad.apk"
            src.write_bytes(b"apk")
            with self.assertRaises(ValueError):
                m.bootstrap(root/"site",src)
            self.assertFalse((root/"site/latest.json").exists())

    def test_public_live_hash_not_just_metadata(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            raw = b"apk"
            rec = m.metadata("v0.2.3",hashlib.sha256(raw).hexdigest(), len(raw))
            m.finish(root,[rec])
            replies = [(root/"latest.json").read_bytes(), (root/"archive.json").read_bytes()]
            with patch.object(m,"read_public",side_effect=[*replies,raw]):
                m.verify_live(root)
            with patch.object(m,"read_public",side_effect=[*replies,b"no!"]):
                with self.assertRaises(ValueError): m.verify_live(root)


if __name__ == "__main__":
    unittest.main()
