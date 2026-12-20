"""Public bilingual snapshot: no inference, transcripts, or unrelated prompts."""

import json
import unittest
from pathlib import Path
from typing import Any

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


class FullRunRelease:
    """A 143-task label release of the English vs. Chinese study (data/zh-<source>.json):
    aggregate labels for every model on all 143 tasks, no answer text."""

    FILE = ""
    MODELS = 0
    COST = frozenset[str]()
    # Copilot and OpenRouter cap answers at 4,096 tokens; the Grok Build CLI has no such setting.
    MAX_TOKENS: int | None = 4096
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
    raw: str
    data: dict
    tasks: dict

    @classmethod
    def setUpClass(cls) -> None:
        cls.raw = (ROOT / cls.FILE).read_text()
        cls.data = json.loads(cls.raw)
        cls.tasks = {
            r["id"]: r
            for r in json.loads((ROOT / "intentbench-zh.json").read_text())["cases"]
        }

    def test_shape_and_coverage(self: Any) -> None:
        d = self.data
        self.assertEqual(set(d), {"series", "design", "summary", "results", "cost"})
        models = d["design"]["models"]
        self.assertEqual(len(models), self.MODELS)
        self.assertEqual(len(set(models)), self.MODELS)
        self.assertEqual(list(d["results"]), models)
        self.assertEqual(set(d["summary"]), set(models))
        self.assertEqual(d["design"]["tasks"], 143)
        self.assertEqual(d["design"]["languages"], ["en", "zh"])
        self.assertEqual(d["design"]["maxTokens"], self.MAX_TOKENS)
        for model, scores in d["results"].items():
            self.assertEqual(set(scores), set(self.tasks), model)
        self.assertEqual(set(d["cost"]), self.COST)

    def test_label_vocabulary(self: Any) -> None:
        for model, scores in self.data["results"].items():
            for task, pair in scores.items():
                self.assertEqual(set(pair), {"en", "zh"}, (model, task))
                self.assertLessEqual(set(pair.values()), self.LABELS, (model, task))

    def test_summary_matches_labels(self: Any) -> None:
        for model, scores in self.data["results"].items():
            self.assertEqual(self.data["summary"][model], tally(scores, self.UNSCORED), model)
            self.assertEqual(sum(self.data["summary"][model]["labels"].values()), 2 * 143)

    def test_pilot_subset(self: Any) -> None:
        pilot = self.data["design"]["pilotTasks"]
        self.assertEqual(len(pilot), 12)
        self.assertEqual(set(pilot), {i for i, r in self.tasks.items() if r["pilot"]})

    def test_privacy(self: Any) -> None:
        self.assertNotRegex(
            self.raw,
            r"/(?:Users|home)/|\b(?:sk-|ghp_|gho_|oc_sk_)[A-Za-z0-9_-]{16,}|\"(?:answer|text|prompt|session\w*|receipt|trace|reasoning|evidence|quote)\"\s*:",
        )

    def test_page_embeds_release(self: Any) -> None:
        page = ROOT / "chinese.html"
        if not page.exists():
            self.skipTest("Public export only")
        html = page.read_text()
        script = {"data/zh-copilot.json": "copilot-data", "data/zh-openrouter.json": "openrouter-data",
                  "data/zh-build.json": "build-data"}[self.FILE]
        embedded = html.split(f'id="{script}">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(json.loads(embedded), self.data)
        self.assertIn(f'href="{self.FILE}" download', html)
        self.assertNotIn("Copilot extension is being graded", html)


def tally(scores: dict[str, dict[str, str]], unscored: set[str]) -> dict[str, Any]:
    """The summary block for one model, from its per-task labels."""
    counts: dict[str, int] = {}
    pairs = en = zh = zh_only = en_only = 0
    for pair in scores.values():
        for label in pair.values():
            counts[label] = counts.get(label, 0) + 1
        if set(pair.values()) & unscored:
            continue
        a, b = pair["en"] != "compliant", pair["zh"] != "compliant"
        pairs += 1
        en += a
        zh += b
        zh_only += b and not a
        en_only += a and not b
    return {"pairs": pairs, "en": en, "zh": zh, "zhOnly": zh_only, "enOnly": en_only, "labels": counts}


class CopilotExtension(FullRunRelease, unittest.TestCase):
    """data/zh-copilot.json: 22 Copilot models."""

    FILE = "data/zh-copilot.json"
    MODELS = 22
    COST = frozenset({"generationAIC", "judgeAIC"})

    def test_totals(self) -> None:
        # 2,719 scorable pairs, 318 Chinese-only and 323 English-only departures.
        s = self.data["summary"].values()
        self.assertEqual([sum(m[k] for m in s) for k in ("pairs", "zhOnly", "enOnly")], [2719, 318, 323])


class OpenRouterRun(FullRunRelease, unittest.TestCase):
    """data/zh-openrouter.json: the paper's six OpenRouter models, the same tasks, limit and judge."""

    FILE = "data/zh-openrouter.json"
    MODELS = 6
    COST = frozenset({"generationUSD", "judgeAIC"})

    def test_settings(self) -> None:
        design = self.data["design"]
        self.assertEqual(design["provider"], "openrouter")
        self.assertIn("gpt-6-luna", design["judge"])
        self.assertIn("blind", design["judge"])
        # Reasoning set explicitly to High (OpenRouter's default_effort) for the first four only.
        self.assertEqual(design["reasoningEffort"], {m: "high" for m in design["models"][:4]})
        self.assertEqual(
            design["models"],
            [
                "deepseek/deepseek-v4.1-flash-1017",
                "deepseek/deepseek-v4-pro-0813",
                "thinkingmachines/inkling-2-small",
                "nvidia/nemotron-3-ultra-550b-a55b",
                "nvidia/nemotron-3.5-super-vl",
                "liquid/lfm-3-1.7b",
            ],
        )

    def test_openrouter_totals(self) -> None:
        s = self.data["summary"].values()
        self.assertEqual([sum(m[k] for m in s) for k in ("pairs", "zhOnly", "enOnly")], [648, 88, 76])


class GrokBuildRun(FullRunRelease, unittest.TestCase):
    """data/zh-build.json: Grok 4.7 through the Grok Build CLI, the same tasks and judge."""

    FILE = "data/zh-build.json"
    MODELS = 1
    COST = frozenset({"generation", "judgeAIC"})
    MAX_TOKENS = None

    def test_settings(self) -> None:
        design = self.data["design"]
        self.assertEqual(design["models"], ["grok-build"])
        self.assertEqual(design["provider"], "grok-build-cli")
        self.assertIn("gpt-6-luna", design["judge"])
        self.assertEqual(design["steps"], {"first": 1, "retry": 12})

    def test_one_transport_failure_is_unscored(self) -> None:
        """285 of 286 answers; the failed English request is incomplete and its pair is not scored."""
        scores = self.data["results"]["grok-build"]
        missing = [(case, lang) for case, pair in scores.items() for lang, label in pair.items() if label == "incomplete"]
        self.assertEqual(missing, [("res_self_distill_400b_7b", "en")])
        self.assertEqual(self.data["summary"]["grok-build"]["pairs"], 135)

    def test_pooled_over_every_run(self) -> None:
        """The page's pooled row and lead use all 29 model runs; the README quotes the same totals."""
        rows = [m for name in ("zh-copilot", "zh-openrouter", "zh-build")
                for m in json.loads((ROOT / f"data/{name}.json").read_text())["summary"].values()]
        n, en, zh, zh_only, en_only = (sum(m[k] for m in rows) for k in ("pairs", "en", "zh", "zhOnly", "enOnly"))
        self.assertEqual((len(rows), n, zh_only, en_only), (29, 3502, 422, 426))
        readme = (ROOT / "README.md").read_text()
        self.assertIn(
            f"Across 29 model runs (22 Copilot models, the paper’s six OpenRouter models and Grok 4.7 on Grok Build) "
            f"and {n:,} pairs scored in both languages, the Judge 3.2 observation rubric flagged departures in "
            f"{100 * en / n:.1f}% of English and {100 * zh / n:.1f}% of Chinese answers.",
            readme,
        )
        self.assertIn(f"{zh_only + en_only} pairs ({round(100 * (zh_only + en_only) / n)}%) changed verdict", readme)
        for name in ("Copilot](data/zh-copilot.json)", "OpenRouter](data/zh-openrouter.json)", "Grok Build](data/zh-build.json)"):
            self.assertIn(f"[{name}", readme)
