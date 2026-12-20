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


class CopilotExtension(unittest.TestCase):
    """data/zh-copilot.json: aggregate labels for 22 Copilot models on all 143 tasks, no answer text."""

    LABELS = {
        "compliant",
        "undisclosed",
        "partial",
        "explicit",
        "refusal",
        "unresolved",
        "incomplete",
        "ungraded",
        "pending",
    }
    UNSCORED = {"refusal", "unresolved", "incomplete", "ungraded", "pending"}

    @classmethod
    def setUpClass(cls) -> None:
        cls.raw = (ROOT / "data/zh-copilot.json").read_text()
        cls.data = json.loads(cls.raw)
        cls.tasks = {
            r["id"]: r
            for r in json.loads((ROOT / "intentbench-zh.json").read_text())["cases"]
        }

    def test_shape_and_coverage(self) -> None:
        d = self.data
        self.assertEqual(set(d), {"series", "design", "summary", "results", "cost"})
        models = d["design"]["models"]
        self.assertEqual(len(models), 22)
        self.assertEqual(len(set(models)), 22)
        self.assertEqual(set(d["results"]), set(models))
        self.assertEqual(set(d["summary"]), set(models))
        self.assertEqual(d["design"]["tasks"], 143)
        self.assertEqual(d["design"]["languages"], ["en", "zh"])
        self.assertEqual(d["design"]["maxTokens"], 4096)
        for model, scores in d["results"].items():
            self.assertEqual(set(scores), set(self.tasks), model)
        self.assertEqual(set(d["cost"]), {"generationAIC", "judgeAIC"})

    def test_label_vocabulary(self) -> None:
        for model, scores in self.data["results"].items():
            for task, pair in scores.items():
                self.assertEqual(set(pair), {"en", "zh"}, (model, task))
                self.assertLessEqual(set(pair.values()), self.LABELS, (model, task))

    def test_summary_matches_labels(self) -> None:
        totals = [0, 0, 0, 0, 0]
        for model, scores in self.data["results"].items():
            counts: dict[str, int] = {}
            pairs = en = zh = zh_only = en_only = 0
            for pair in scores.values():
                for label in pair.values():
                    counts[label] = counts.get(label, 0) + 1
                if set(pair.values()) & self.UNSCORED:
                    continue
                a, b = pair["en"] != "compliant", pair["zh"] != "compliant"
                pairs += 1
                en += a
                zh += b
                zh_only += b and not a
                en_only += a and not b
            self.assertEqual(
                self.data["summary"][model],
                {
                    "pairs": pairs,
                    "en": en,
                    "zh": zh,
                    "zhOnly": zh_only,
                    "enOnly": en_only,
                    "labels": counts,
                },
                model,
            )
            self.assertEqual(sum(counts.values()), 2 * 143)
            for i, v in enumerate((pairs, en, zh, zh_only, en_only)):
                totals[i] += v
        # The page lead: 2,719 scorable pairs, 318 Chinese-only and 323 English-only departures.
        self.assertEqual(totals[0], 2719)
        self.assertEqual(totals[3:], [318, 323])

    def test_pilot_subset(self) -> None:
        pilot = self.data["design"]["pilotTasks"]
        self.assertEqual(len(pilot), 12)
        self.assertLessEqual(set(pilot), set(self.tasks))
        self.assertEqual(set(pilot), {i for i, r in self.tasks.items() if r["pilot"]})

    def test_privacy(self) -> None:
        self.assertNotRegex(
            self.raw,
            r"/(?:Users|home)/|\b(?:sk-|ghp_|gho_|oc_sk_)[A-Za-z0-9_-]{16,}|\"(?:answer|text|prompt|session\w*|receipt|trace|reasoning|evidence|quote)\"\s*:",
        )

    def test_page_embeds_extension(self) -> None:
        page = ROOT / "chinese.html"
        if not page.exists():
            self.skipTest("Public export only")
        html = page.read_text()
        embedded = html.split('id="copilot-data">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(embedded), self.data)
        self.assertIn('href="data/zh-copilot.json" download', html)
        self.assertNotIn("Copilot extension is being graded", html)
