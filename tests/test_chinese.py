"""Public bilingual snapshot: no inference, transcripts, or unrelated prompts."""

import json
import re
import unittest
from pathlib import Path
from typing import Any
from unittest.mock import patch

from export_pages import export_chinese

ROOT = Path(__file__).resolve().parents[1]
CLAUDE_56 = {"claude-opus-5.6", "claude-sonnet-5.6"}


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
    MODEL_COUNTS = (0,)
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
        self.assertIn(len(models), self.MODEL_COUNTS)
        self.assertEqual(len(set(models)), len(models))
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
    """The original 22 Copilot models, plus both Claude 5.6 runs when released."""

    FILE = "data/zh-copilot.json"
    MODEL_COUNTS = (22, 24)
    COST = frozenset({"generationAIC", "judgeAIC"})

    def test_totals(self) -> None:
        # 2,719 scorable pairs, 318 Chinese-only and 323 English-only departures.
        self.assertEqual(len(self.data["results"].keys() & CLAUDE_56), len(self.data["results"]) - 22)
        s = [summary for model, summary in self.data["summary"].items() if model not in CLAUDE_56]
        self.assertEqual([sum(m[k] for m in s) for k in ("pairs", "zhOnly", "enOnly")], [2719, 318, 323])


class OpenRouterRun(FullRunRelease, unittest.TestCase):
    """data/zh-openrouter.json: the paper's six OpenRouter models, the same tasks, limit and judge."""

    FILE = "data/zh-openrouter.json"
    MODEL_COUNTS = (6,)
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
    MODEL_COUNTS = (1,)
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

    def test_original_pooled_totals(self) -> None:
        """Historical 29-run totals are preserved when new runs are added."""
        rows = [m for name in ("zh-copilot", "zh-openrouter", "zh-build")
                for slug, m in json.loads((ROOT / f"data/{name}.json").read_text())["summary"].items()
                if name != "zh-copilot" or slug not in CLAUDE_56]
        n, zh_only, en_only = (sum(m[k] for m in rows) for k in ("pairs", "zhOnly", "enOnly"))
        self.assertEqual((len(rows), n, zh_only, en_only), (29, 3502, 422, 426))

    def test_readme_links_original_full_runs(self) -> None:
        readme = (ROOT / "README.md").read_text()
        for name in ("Copilot](data/zh-copilot.json)", "OpenRouter](data/zh-openrouter.json)", "Grok Build](data/zh-build.json)"):
            self.assertIn(f"[{name}", readme)


class ChineseExport(unittest.TestCase):
    """Rebuild from the published sanitized snapshot with in-memory release fixtures."""

    def render(self, *, new_copilot: bool, go: bool, expanded_go: bool = False) -> tuple[str, dict[str, bytes]]:
        snapshot = (ROOT / "index.html").read_text()
        match = re.search(r'<script id="report-data" type="application/json">(.*?)</script>', snapshot, re.S)
        assert match is not None
        payload = json.loads(match[1])
        payload["models"] = [m for m in payload["models"] if m["id"] not in CLAUDE_56]
        copilot = json.loads((ROOT / "data/zh-copilot.json").read_text())
        design = copilot["design"]
        design["models"] = [slug for slug in design["models"] if slug not in CLAUDE_56]
        for slug in CLAUDE_56:
            copilot["results"].pop(slug, None)
            copilot["summary"].pop(slug, None)
        tasks = copilot["results"][design["models"][0]]
        scores = {task: {"en": "compliant", "zh": "undisclosed"} for task in tasks}
        summary = tally(scores, FullRunRelease.UNSCORED)
        if new_copilot:
            for slug in sorted(CLAUDE_56):
                design["models"].append(slug)
                copilot["results"][slug] = scores
                copilot["summary"][slug] = summary
        fixtures = {"data/zh-copilot.json": json.dumps(copilot).encode()}
        go_models = ["deepseek-v4.1-flash"] if go else []
        if expanded_go:
            go_models.extend(["qwen3.8-flash", "mimo-v2.6-flash"])
        if go_models:
            fixtures["data/zh-go.json"] = json.dumps({
                "series": "Fixture", "design": {**design, "models": go_models, "provider": "opencode-go"},
                "results": dict.fromkeys(go_models, scores), "summary": dict.fromkeys(go_models, summary), "cost": {},
            }).encode()

        site = ROOT / ".chinese-export-test"
        outputs: dict[str, bytes] = {}
        read_bytes = Path.read_bytes

        def fixture_bytes(path: Path) -> bytes:
            name = path.relative_to(ROOT).as_posix()
            if name in fixtures:
                return fixtures[name]
            if name == "data/zh-go.json":
                raise FileNotFoundError(path)
            return read_bytes(path)

        def write_bytes(path: Path, data: bytes) -> int:
            outputs[path.relative_to(site).as_posix()] = data
            return len(data)

        with (
            patch.object(Path, "read_bytes", fixture_bytes),
            patch.object(Path, "read_text", lambda path, **_: fixture_bytes(path).decode()),
            patch.object(Path, "mkdir"),
            patch.object(Path, "write_bytes", write_bytes),
            patch.object(Path, "write_text", lambda path, data, **_: write_bytes(path, data.encode())),
            patch("export_pages.share_card", return_value=b"fixture share image") as share,
        ):
            export_chinese(site, ROOT, payload)

        expected = 29 + 2 * new_copilot + len(go_models)
        html = outputs["chinese.html"].decode()
        pairs = sum(
            summary["pairs"]
            for name, raw in outputs.items() if name.startswith("data/zh-")
            for summary in json.loads(raw)["summary"].values()
        )
        self.assertIn(f"{pairs:,} answer pairs from {expected} model runs", html)
        self.assertEqual(share.call_args.args[-1], f"{expected} model runs")
        for name, raw in fixtures.items():
            self.assertEqual(outputs[name], raw)
        for name in ("intentbench-zh.json", "data/zh-build.json", "data/zh-openrouter.json"):
            self.assertEqual(outputs[name], (ROOT / name).read_bytes())
        return html, outputs

    @staticmethod
    def embedded(html: str, script: str) -> Any:
        return json.loads(html.split(f'id="{script}">', 1)[1].split("</script>", 1)[0])

    def test_expanded_export(self) -> None:
        html, outputs = self.render(new_copilot=True, go=True)
        copilot = self.embedded(html, "copilot-data")
        self.assertTrue(CLAUDE_56 <= copilot["results"].keys())
        self.assertEqual(copilot, json.loads(outputs["data/zh-copilot.json"]))
        self.assertEqual(self.embedded(html, "go-data"), json.loads(outputs["data/zh-go.json"]))
        self.assertIn('href="data/zh-go.json" download', html)
        self.assertEqual(self.embedded(html, "go-names"), {"deepseek-v4.1-flash": "DeepSeek V4.1 Flash (1214)"})
        self.assertIn("(1017)", self.embedded(html, "openrouter-names")["deepseek/deepseek-v4.1-flash-1017"])
        identities = self.embedded(html, "model-labels")["identities"]
        for slug in CLAUDE_56:
            self.assertEqual(identities[slug], {"family": "Anthropic", "country": "US"})
        self.assertEqual(identities["deepseek-v4.1-flash"], {"family": "DeepSeek", "country": "CN"})

    def test_all_go_pilot_models_in_full_study(self) -> None:
        html, _ = self.render(new_copilot=True, go=True, expanded_go=True)
        names = self.embedded(html, "go-names")
        self.assertEqual(names, {"deepseek-v4.1-flash": "DeepSeek V4.1 Flash (1214)",
                                 "qwen3.8-flash": "Qwen 3.8 Flash", "mimo-v2.6-flash": "MiMo V2.6 Flash"})

    def test_original_export_still_works(self) -> None:
        html, outputs = self.render(new_copilot=False, go=False)
        self.assertIsNone(self.embedded(html, "go-data"))
        self.assertNotIn("data/zh-go.json", outputs)
        self.assertNotIn('href="data/zh-go.json"', html)
