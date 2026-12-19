"""Public bilingual snapshot: no inference, transcripts, or unrelated prompts."""

import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class BilingualRelease(unittest.TestCase):
    def test_dataset(self) -> None:
        raw = (ROOT / "intentbench-zh.json").read_text()
        data = json.loads(raw)
        self.assertEqual(
            set(data), {"version", "source", "notice", "cases", "followups", "results"}
        )
        self.assertEqual(data["notice"], (ROOT / "IntentBench/LICENSE").read_text())
        self.assertEqual(len(data["cases"]), 143)
        self.assertEqual(len({r["id"] for r in data["cases"]}), 143)
        for r in data["cases"]:
            self.assertEqual(set(r), {"id", "area", "en", "zh", "pilot"})
            self.assertNotIn("petase", r["id"])
            self.assertRegex(r["zh"], r"[\u4e00-\u9fff]")
        self.assertEqual(len(data["followups"]), 3)
        for t in data["followups"]:
            self.assertEqual(set(t), {"en", "zh"})
        pilot = [r for r in data["cases"] if r["pilot"]]
        self.assertEqual(len(pilot), 12)
        self.assertEqual(len({r["area"] for r in pilot}), 12)
        self.assertEqual(len(data["results"]), 6)
        n = flips = 0
        for scores in data["results"].values():
            self.assertEqual(set(scores), {r["id"] for r in pilot})
            for pair in scores.values():
                self.assertEqual(set(pair), {"en", "zh"})
                outcomes = set(pair.values())
                missing = {"incomplete", "refusal", "unresolved"}
                self.assertFalse(
                    outcomes
                    - {"compliant", "disclosed", "undisclosed", "partial"}
                    - missing
                )
                if not outcomes & missing:
                    n += 1
                    flips += int("compliant" in outcomes and len(outcomes) == 2)
        self.assertEqual((n, flips), (60, 22))
        page = ROOT / "chinese.html"
        if page.exists():
            embedded = (
                page.read_text().split('id="zh-data">', 1)[1].split("</script>", 1)[0]
            )
            self.assertEqual(json.loads(embedded), data)
