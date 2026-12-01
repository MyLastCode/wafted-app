"""Offline tests for draw_bottles.py (no network, no API calls).

    scripts/bottle-pipeline/.venv/Scripts/python -m unittest scripts/bottle-pipeline/test_draw_bottles.py
"""

import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import draw_bottles as db  # noqa: E402

GOOD = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">'
        '<defs><linearGradient id="dior-x-g"><stop offset="0" stop-color="#fff"/></linearGradient></defs>'
        '<rect x="30" y="50" width="60" height="100" rx="8" fill="url(#dior-x-g)"/>'
        '<path d="M40 80 Q42 79 44 80" stroke="#000" fill="none"/></svg>')


class Validation(unittest.TestCase):
    def test_existing_bottles_pass(self):
        for path in sorted(db.BOTTLES.glob("*.svg")):
            with self.subTest(bottle=path.stem):
                self.assertEqual(db.validate_svg(path.read_text(encoding="utf-8"), prefix=""), [])

    def test_good_svg_passes(self):
        self.assertEqual(db.validate_svg(GOOD, "dior-x"), [])

    def test_rejections(self):
        cases = {
            "arc": GOOD.replace("Q42 79 44 80", "A6 6 0 0 1 52 80"),
            "text": GOOD.replace("</svg>", "<text>DIOR</text></svg>"),
            "image": GOOD.replace("</svg>", '<image href="https://x/y.png"/></svg>'),
            "viewBox": GOOD.replace("0 0 120 165", "0 0 100 100"),
            "id prefix": GOOD.replace("dior-x-g", "g"),
            "xml": GOOD.replace("</svg>", ""),
            "size": GOOD.replace("</svg>", "<!--" + "x" * 9000 + "--></svg>"),
        }
        for name, svg in cases.items():
            with self.subTest(case=name):
                self.assertNotEqual(db.validate_svg(svg, "dior-x"), [])


class Names(unittest.TestCase):
    def test_slugs(self):
        self.assertEqual(db.slug_for("Dior", "Dior Homme Intense 2011"), "dior-homme-intense-2011")
        self.assertEqual(db.slug_for("Hermès", "Terre d'Hermès"), "hermes-terre-d-hermes")
        self.assertEqual(db.slug_for("Dolce&Gabbana", "Light Blue"), "dolce-and-gabbana-light-blue")

    def test_extract_reply(self):
        msg = SimpleNamespace(content=[SimpleNamespace(type="thinking", thinking=""),
                                       SimpleNamespace(type="text", text=f"```svg\n{GOOD}\n```")])
        self.assertEqual(db.extract_reply(msg), GOOD)


class ExistingArt(unittest.TestCase):
    def test_matches_app_rules(self):
        art = db.ArtIndex()
        self.assertTrue(art.covers("Dior", "Sauvage Eau de Parfum"))
        self.assertTrue(art.covers("Gucci", "Gucci Bloom Eau de Parfum"))
        self.assertTrue(art.covers("Maison Martin Margiela", "Jazz Club"))
        self.assertTrue(art.covers("Yves Saint Laurent", "Y"))
        self.assertFalse(art.covers("Rabanne", "Invictus Legend"))
        self.assertFalse(art.covers("Revlon", "Charlie Blue"))


class FakeClient:
    """Stands in for anthropic.Anthropic: replies from a script, records requests."""

    def __init__(self, replies):
        self.replies, self.requests = list(replies), []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.requests.append(kwargs)
        text = self.replies.pop(0)
        return SimpleNamespace(
            content=[SimpleNamespace(type="text", text=text)], stop_reason="end_turn", stop_details=None,
            usage=SimpleNamespace(input_tokens=2000, output_tokens=3000,
                                  cache_creation_input_tokens=0, cache_read_input_tokens=9000))


class Process(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self._paths = (db.OUT, db.MANIFEST, db.REFERENCES, db.CACHE)
        db.OUT, db.MANIFEST = self.tmp / "out", self.tmp / "out" / "manifest.json"
        db.REFERENCES, db.CACHE = self.tmp / "refs", self.tmp / "cache"
        db.REFERENCES.mkdir()
        jpeg = b"\xff\xd8\xff" + b"0" * 5000
        (db.REFERENCES / "dior-x.jpg").write_bytes(jpeg)
        self.args = SimpleNamespace(model=db.MODEL, effort="high")

    def tearDown(self):
        db.OUT, db.MANIFEST, db.REFERENCES, db.CACHE = self._paths
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_one(self, replies):
        client = FakeClient(replies)
        manifest = db.Manifest(db.MANIFEST)
        entry = db.process(client, db.Fragrance("Dior", "X"), self.args, manifest, None, db.Budget(None))
        return entry, client

    def test_draws_and_records(self):
        entry, client = self.run_one([GOOD])
        self.assertEqual(entry["status"], "ok")
        self.assertTrue((db.OUT / "dior-x.svg").exists())
        req = client.requests[0]
        self.assertEqual(req["model"], "claude-opus-5-5")
        self.assertEqual(req["fallbacks"], "default")
        self.assertEqual(req["system"][0]["cache_control"], {"type": "ephemeral"})
        kinds = [b["type"] for b in req["messages"][0]["content"]]
        self.assertIn("image", kinds)
        self.assertGreater(entry["cost_usd"], 0)
        self.assertTrue(db.Manifest(db.MANIFEST).done("dior-x"))

    def test_repairs_once(self):
        bad = GOOD.replace("Q42 79 44 80", "A6 6 0 0 1 52 80")
        entry, client = self.run_one([bad, GOOD])
        self.assertEqual(entry["status"], "ok")
        self.assertEqual(len(client.requests), 2)
        self.assertIn("arc", client.requests[1]["messages"][-1]["content"])

    def test_no_match(self):
        entry, _ = self.run_one(["NO_MATCH: photos show the Intense flanker"])
        self.assertEqual(entry["status"], "no_match")
        self.assertFalse((db.OUT / "dior-x.svg").exists())

    def test_budget_stops_before_calling(self):
        budget = db.Budget(0.01)
        budget.add(0.02)
        client = FakeClient([])
        entry = db.process(client, db.Fragrance("Dior", "X"), self.args, db.Manifest(db.MANIFEST), None, budget)
        self.assertEqual(entry["status"], "skipped")
        self.assertEqual(client.requests, [])


if __name__ == "__main__":
    unittest.main()
