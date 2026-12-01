"""Offline tests for draw_bottles.py (no network, no API calls).

    scripts/bottle-pipeline/.venv/Scripts/python -m unittest scripts/bottle-pipeline/test_draw_bottles.py
"""

import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
import draw_bottles as db  # noqa: E402

GOOD = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 165" width="240" height="330">'
        '<defs><linearGradient id="dior-x-g"><stop offset="0" stop-color="#fff"/></linearGradient></defs>'
        '<rect x="30" y="50" width="60" height="100" rx="8" fill="url(#dior-x-g)"/>'
        '<path d="M40 80 Q42 79 44 80" stroke="#000" fill="none"/></svg>')
GOOD_V2 = GOOD.replace('rx="8"', 'rx="14"')
BAD_ARC = GOOD.replace("Q42 79 44 80", "A6 6 0 0 1 52 80")


def photo(colour=(176, 30, 40)) -> bytes:
    """A fake product shot: a coloured bottle on a white studio backdrop."""
    img = Image.new("RGB", (200, 260), (250, 250, 250))
    for x in range(70, 130):
        for y in range(60, 240):
            img.putpixel((x, y), colour)
    buf = io.BytesIO()
    img.save(buf, "JPEG")
    return buf.getvalue()


class Validation(unittest.TestCase):
    def test_existing_bottles_pass(self):
        for path in sorted(db.BOTTLES.glob("*.svg")):
            with self.subTest(bottle=path.stem):
                self.assertEqual(db.validate_svg(path.read_text(encoding="utf-8"), prefix=""), [])

    def test_good_svg_passes(self):
        self.assertEqual(db.validate_svg(GOOD, "dior-x"), [])

    def test_rejections(self):
        cases = {
            "arc": BAD_ARC,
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

    def test_render(self):
        png = db.render_png(GOOD)
        self.assertEqual(png[:8], b"\x89PNG\r\n\x1a\n")


class Names(unittest.TestCase):
    def test_slugs(self):
        self.assertEqual(db.slug_for("Dior", "Dior Homme Intense 2011"), "dior-homme-intense-2011")
        self.assertEqual(db.slug_for("Hermès", "Terre d'Hermès"), "hermes-terre-d-hermes")
        self.assertEqual(db.slug_for("Dolce&Gabbana", "Light Blue"), "dolce-and-gabbana-light-blue")

    def test_extract_reply(self):
        msg = SimpleNamespace(content=[SimpleNamespace(type="thinking", thinking=""),
                                       SimpleNamespace(type="text", text=f"```svg\n{GOOD}\n```")])
        self.assertEqual(db.extract_reply(msg), GOOD)


class Colours(unittest.TestCase):
    def test_palette_finds_the_bottle_not_the_backdrop(self):
        colours = db.palette([db.Reference(photo(), "image/jpeg", "test")])
        self.assertTrue(colours)
        top = colours[0][0]
        r, g, b = (int(top[i:i + 2], 16) for i in (1, 3, 5))
        self.assertGreater(r, 140)  # the red bottle
        self.assertLess(g, 80)
        self.assertFalse(any(h in ("#fafafa", "#f9f9f9", "#fbfbfb") for h, _ in colours))


class ExistingArt(unittest.TestCase):
    def test_matches_app_rules(self):
        art = db.ArtIndex()
        self.assertEqual(art.file_for("Dior", "Sauvage Eau de Parfum"), "dior-sauvage")
        self.assertEqual(art.file_for("Gucci", "Gucci Bloom Eau de Parfum"), "gucci-bloom")
        self.assertEqual(art.file_for("Maison Martin Margiela", "Jazz Club"), "margiela-jazz-club")
        self.assertEqual(art.file_for("Yves Saint Laurent", "Y"), "ysl-y")
        self.assertIsNone(art.file_for("Rabanne", "Invictus Legend"))
        self.assertIsNone(art.file_for("Revlon", "Charlie Blue"))

    def test_redraw_picks_plainest_name(self):
        catalog = [db.Fragrance("Dior", "Sauvage Eau de Parfum"), db.Fragrance("Dior", "Sauvage"),
                   db.Fragrance("Revlon", "Charlie Blue")]
        todo = db.existing_as_todo(catalog, db.ArtIndex())
        self.assertEqual([(f.name, f.key) for f in todo], [("Sauvage", "dior-sauvage")])


class FakeClient:
    """Stands in for anthropic.Anthropic: replies from a script, records requests."""

    def __init__(self, replies):
        self.replies, self.requests = list(replies), []
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        # Snapshot the conversation as sent (the caller keeps appending to it).
        self.requests.append({**kwargs, "messages": list(kwargs["messages"])})
        text = self.replies.pop(0)
        return SimpleNamespace(
            content=[SimpleNamespace(type="text", text=text)], stop_reason="end_turn", stop_details=None,
            usage=SimpleNamespace(input_tokens=2000, output_tokens=3000,
                                  cache_creation_input_tokens=0, cache_read_input_tokens=9000))


class Sandbox(unittest.TestCase):
    """Points the module's folders at a temp dir; real assets are never touched."""

    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self._saved = (db.OUT, db.MANIFEST, db.REFERENCES, db.CACHE, db.BOTTLES, db.BOTTLE_ART_TS)
        db.OUT, db.MANIFEST = self.tmp / "out", self.tmp / "out" / "manifest.json"
        db.REFERENCES, db.CACHE = self.tmp / "refs", self.tmp / "cache"
        db.REFERENCES.mkdir()
        (db.REFERENCES / "dior-x.jpg").write_bytes(photo())
        bottles = self.tmp / "bottles"
        shutil.copytree(self._saved[4], bottles)
        ts = self.tmp / "bottleArt.ts"
        shutil.copyfile(self._saved[5], ts)
        db.BOTTLES, db.BOTTLE_ART_TS = bottles, ts
        self.args = SimpleNamespace(model=db.MODEL, effort="high", review_rounds=2)

    def tearDown(self):
        db.OUT, db.MANIFEST, db.REFERENCES, db.CACHE, db.BOTTLES, db.BOTTLE_ART_TS = self._saved
        shutil.rmtree(self.tmp, ignore_errors=True)

    def run_one(self, replies, frag=None, budget=None):
        client = FakeClient(replies)
        frag = frag or db.Fragrance("Dior", "X")
        entry = db.process(client, frag, self.args, db.Manifest(db.MANIFEST), None,
                           budget or db.Budget(None))
        return entry, client


class Process(Sandbox):
    def test_draws_reviews_and_records(self):
        entry, client = self.run_one([GOOD, "APPROVED"])
        self.assertEqual(entry["status"], "ok")
        self.assertEqual(entry["reviews"], ["approved"])
        self.assertTrue((db.OUT / "dior-x.svg").exists())
        first = client.requests[0]
        self.assertEqual(first["model"], "claude-opus-5-5")
        self.assertEqual(first["fallbacks"], "default")
        self.assertEqual(first["system"][0]["cache_control"], {"type": "ephemeral"})
        text = " ".join(b.get("text", "") for b in first["messages"][0]["content"])
        self.assertIn("Colours measured in the photos", text)
        self.assertIn("#", text.split("Colours measured")[1])
        # The review shows Claude its own drawing, rendered.
        review = client.requests[1]["messages"][-1]["content"]
        self.assertTrue(any(b["type"] == "image" and b["source"]["media_type"] == "image/png" for b in review))
        self.assertTrue(db.Manifest(db.MANIFEST).done("dior-x"))

    def test_review_can_revise(self):
        entry, client = self.run_one([GOOD, GOOD_V2, "APPROVED"])
        self.assertEqual(entry["reviews"], ["revised", "approved"])
        self.assertIn('rx="8"', (db.OUT / "dior-x.draft.svg").read_text(encoding="utf-8"))
        self.assertIn('rx="14"', (db.OUT / "dior-x.svg").read_text(encoding="utf-8"))
        self.assertEqual(len(client.requests), 3)

    def test_repairs_invalid_svg_once(self):
        entry, client = self.run_one([BAD_ARC, GOOD, "APPROVED"])
        self.assertEqual(entry["status"], "ok")
        self.assertIn("arc", client.requests[1]["messages"][-1]["content"])

    def test_gives_up_after_failed_repair(self):
        entry, _ = self.run_one([BAD_ARC, BAD_ARC])
        self.assertEqual(entry["status"], "invalid")
        self.assertFalse(db.Manifest(db.MANIFEST).done("dior-x"))

    def test_no_match(self):
        entry, _ = self.run_one(["NO_MATCH: photos show the Intense flanker"])
        self.assertEqual(entry["status"], "no_match")
        self.assertFalse((db.OUT / "dior-x.svg").exists())

    def test_budget_stops_before_calling(self):
        budget = db.Budget(0.01)
        budget.add(0.02)
        entry, client = self.run_one([], budget=budget)
        self.assertEqual(entry["status"], "skipped")
        self.assertEqual(client.requests, [])


class Promote(Sandbox):
    def test_replaces_existing_art(self):
        (db.REFERENCES / "dior-sauvage.jpg").write_bytes(photo((20, 40, 120)))
        svg = GOOD.replace("dior-x", "dior-sauvage")
        frag = db.Fragrance("Dior", "Sauvage", file_stem="dior-sauvage")
        entry, _ = self.run_one([svg, "APPROVED"], frag=frag)
        self.assertEqual(entry["replaces"], "dior-sauvage")
        db.promote(["dior-sauvage"])
        self.assertEqual((db.BOTTLES / "dior-sauvage.svg").read_text(encoding="utf-8"), svg + "\n")

    def test_registers_new_art(self):
        (db.REFERENCES / "revlon-charlie-blue.jpg").write_bytes(photo((40, 60, 160)))
        svg = GOOD.replace("dior-x", "revlon-charlie-blue")
        self.run_one([svg, "APPROVED"], frag=db.Fragrance("Revlon", "Charlie Blue"))
        db.promote(["revlon-charlie-blue"])
        self.assertTrue((db.BOTTLES / "revlon-charlie-blue.svg").exists())
        self.assertEqual(db.ArtIndex(db.BOTTLE_ART_TS).file_for("Revlon", "Charlie Blue"),
                         "revlon-charlie-blue")
        manifest = json.loads(db.MANIFEST.read_text(encoding="utf-8"))
        self.assertEqual(manifest[0]["status"], "ok")


if __name__ == "__main__":
    unittest.main()
