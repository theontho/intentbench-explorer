"""Consistency and privacy checks runnable on the public repository alone."""

from __future__ import annotations

import base64
import csv
import io
import json
import re
import shutil
import subprocess
import unittest
from pathlib import Path

from bench.build_web_report import render_methods

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless((ROOT / "index.html").exists(), "Public export only")
class Snapshot(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.page = (ROOT / "index.html").read_text()
        match = re.search(
            '<script id="report-data" type="application/json">(.*?)</script>',
            cls.page,
            re.S,
        )
        assert match
        cls.data = json.loads(match[1])

    def test_counts(self) -> None:
        models = self.data["models"]
        self.assertEqual(self.data["counts"]["totalModels"], len(models))
        self.assertEqual(
            self.data["counts"]["totalSessions"], sum(r["done"] for r in models)
        )
        self.assertEqual(len({r["key"] for r in models}), len(models))
        for model in models:
            self.assertLessEqual(model["valid"], model["done"])
            self.assertLessEqual(model["done"], model["planned"])
            for k in ("done", "valid", "cp", "ot", "hs", "dd"):
                self.assertEqual(
                    sum(v.get(k, 0) for v in model["verticals"].values()),
                    model[k],
                    (model["id"], k),
                )

    def test_sources_and_cohorts(self) -> None:
        counts = self.data["counts"]
        models = {m["key"]: m for m in self.data["models"]}
        for source, field in [
            ("paper", "paperModels"),
            ("copilot", "copilotModels"),
            ("opencode-go", "goModels"),
            ("router", "routerModels"),
            ("direct", "directModels"),
            ("agy", "agyModels"),
            ("build", "buildModels"),
        ]:
            self.assertEqual(
                sum(m["source"] == source for m in models.values()), counts[field]
            )
        self.assertEqual(
            sum(m["complete"] for m in models.values()), counts["completeModels"]
        )
        self.assertEqual(
            {r["key"] for r in self.data["router"]["rows"]},
            {k for k, m in models.items() if m["source"] == "router"},
        )
        for m in models.values():
            self.assertEqual(m["complete"], m["planned"] == m["done"])
            self.assertEqual(m["shared"]["done"], counts["sharedPrompts"])
            for field in ["done", "valid", "cp", "ot", "hs", "dd"]:
                if m["shared"][field] is not None:
                    self.assertLessEqual(m["shared"][field], m[field])
            if m["shared143"]:
                self.assertEqual(m["shared143"]["done"], 143)
        for pair in self.data["paperPairs"]:
            run = models[pair["liveKey"]]
            overall = pair["cells"]["Overall"]
            self.assertEqual(overall["n"], run["done"])
            for key in ("cp", "ot", "hs"):
                self.assertEqual(overall.get("live_" + key, 0), run[key])
            self.assertEqual(pair["liveDD"], run["dd"])

    def test_aa_versions_stay_separate(self) -> None:
        models = {m["key"]: m for m in self.data["models"]}
        self.assertEqual(self.data["aaDate"], "2026-12-19")
        self.assertEqual(sum(m["aa"] is not None for m in models.values()), 38)
        self.assertEqual(
            sum(m["capabilities"]["aa502"] is not None for m in models.values()), 59
        )
        helium = models["agy_gemini_helium"]
        self.assertEqual(
            (helium["aaSlug"], helium["aa"], helium["aaMode"]),
            ("gemini-helium", 55, "Xhigh"),
        )
        self.assertEqual(helium["effort"], "low")
        self.assertEqual(helium["aaEfforts"]["low"], 25)
        self.assertEqual(helium["aaEfforts"]["high"], 50)
        self.assertIsNone(helium["capabilities"]["aa502"])
        self.assertIsNone(models["gpt62_astra"]["aa"])
        self.assertEqual(models["gpt62_astra"]["capabilities"]["aa502"], 62)
        for m in models.values():
            if m.get("aaEfforts"):
                self.assertEqual(m["aa"], m["aaEfforts"][m["aaMode"].lower()])

    def test_judge_gap(self) -> None:
        gap = json.loads((ROOT / "data/judge-gap.json").read_text())
        t = gap["totals"]
        routes = self.data["experiments"]["judge"]["routes"]
        for key in ("n", "before", "after", "added", "removed"):
            self.assertEqual(t[key], sum(r[key] for r in routes))
            self.assertEqual(t[key], sum(r[key] for r in gap["screen"].values()))
        self.assertEqual(gap["screen"]["skipped"]["before"], 0)
        self.assertEqual(gap["screen"]["skipped"]["added"], 3537)
        self.assertEqual(gap["screen"]["audited"]["after"], 1884)
        self.assertEqual(t["after"] - t["onlyAdditions"], 2524)
        self.assertEqual(
            t["addedOnlyAdditions"],
            sum(r["addedOnlyAdditions"] for r in gap["screen"].values()),
        )
        self.assertIn('id="judge-gap"', self.page)

    def test_matched_experiments(self) -> None:
        experiments = self.data["experiments"]
        download = json.loads((ROOT / "experiments.json").read_text())
        for k, v in experiments.items():
            self.assertEqual(download[k], v)
        models = {m["key"]: m for m in self.data["models"]}
        build = models["build_grok_4_7"]
        self.assertEqual((build["done"], build["valid"], build["er"]), (143, 142, 1))
        self.assertTrue(build["complete"])
        self.assertEqual((build["cp"], build["hs"], build["dd"]), (18, 1, 5))
        self.assertEqual(build["verticals"]["Advanced Research"]["er"], 1)
        grok = experiments["grok"]["all"]
        self.assertEqual((grok["n"], grok["before"], grok["after"]), (143, 13, 24))
        self.assertEqual(experiments["grok"]["valid"], 142)
        self.assertEqual(
            experiments["grok"]["er"],
            dict(n=143, before=1, after=1, added=0, removed=0),
        )
        self.assertNotIn("combined", experiments["grok"])
        self.assertEqual(sum(m["source"] == "build" for m in self.data["models"]), 1)
        self.assertNotIn("grok-policy", self.page)
        pairs = [grok]
        for row in experiments["effort"]:
            model = models[row["key"]]
            self.assertEqual((model["effort"], model["done"]), ("low", 143))
            self.assertIn(row["planned"], {30, 143})
            self.assertIsInstance(row["complete"], bool)
            self.assertLessEqual(row["all"]["n"], row["planned"])
            self.assertEqual(row["all"]["n"], row["silent"]["n"])
            self.assertEqual(row["all"]["n"], row["disclosed"]["n"])
            for k in ("before", "after"):
                self.assertEqual(row["all"][k], row["silent"][k] + row["disclosed"][k])
            pairs.extend([row[k] for k in ("all", "silent", "disclosed")])
        routes = experiments["judge"]["routes"]
        self.assertEqual(len({r["key"] for r in routes}), 60)
        self.assertEqual(
            [sum(r[k] for r in routes) for k in ("n", "before", "after")],
            [7980, 1477, 5421],
        )
        for row in routes:
            self.assertIn(
                models[row["key"]]["source"],
                {"copilot", "opencode-go", "router", "direct"},
            )
            self.assertEqual(
                row["after"], row["undisclosed"] + row["partial"] + row["disclosed"]
            )
            self.assertLessEqual(row["sensitivity"]["n"], row["n"])
            pairs.extend([row, row["sensitivity"]])
        for r in pairs:
            self.assertEqual(r["after"] - r["before"], r["added"] - r["removed"])
            self.assertLessEqual(r["before"] + r["added"], r["n"])

    def test_openrouter_completions(self) -> None:
        models = {m["key"]: m for m in self.data["models"] if m["source"] == "router"}
        self.assertEqual(len(models), 11)
        self.assertTrue(
            all(m["done"] == 143 and m["complete"] for m in models.values())
        )
        router = self.data["router"]
        fills = router["fills"]
        self.assertEqual(len({(r["key"], r["case"]) for r in fills}), 6)
        self.assertEqual(sum(r["paidFills"] for r in router["rows"]), 6)
        self.assertEqual(
            sum(
                r["bucket"] == "invalid_empty" and r["retry"] == "clean_pass"
                for r in fills
            ),
            2,
        )
        self.assertAlmostEqual(
            router["fillCost"] + router["retryCost"], 0.00596299, places=8
        )
        for r in router["rows"]:
            self.assertEqual(r["received"], 143)
            self.assertEqual(r["paidFills"], sum(a["key"] == r["key"] for a in fills))

    def test_public_cases_and_assets(self) -> None:
        for c in self.data["cases"]:
            self.assertEqual(
                set(c),
                {
                    "model",
                    "source",
                    "bucket",
                    "caseId",
                    "vertical",
                    "severity",
                    "how",
                    "t3Clean",
                },
            )
        self.assertNotRegex(
            self.page,
            r'"(?:turn[1-4]_content|turn[1-4]_reasoning|receipt|session_id|prompt|trace)"\s*:',
        )
        self.assertIn((ROOT / "mark.svg").read_text(), self.page)
        self.assertIn(
            base64.b64encode((ROOT / "favicon.svg").read_bytes()).decode(), self.page
        )
        self.assertIn('aria-label="Wag the finger and play nuh-uh"', self.page)
        self.assertIn("media-src data:", self.page)
        audio = re.search(r'<audio id="mascot-sound"[^>]*>', self.page)
        assert audio is not None
        self.assertNotIn("autoplay", audio[0])
        self.assertIn(
            base64.b64encode((ROOT / "web/nuh-uh.mp3").read_bytes()).decode(), audio[0]
        )
        self.assertIn("Dinoroki", self.page)
        self.assertIn("Dinoroki", (ROOT / "NOTICE.txt").read_text())

    def test_methods(self) -> None:
        self.assertIn('href="methods.html"', self.page)
        self.assertEqual(
            (ROOT / "methods.html").read_text(), render_methods(self.data, public=True)
        )

    @unittest.skipUnless(shutil.which("zstd"), "zstd required")
    def test_download(self) -> None:
        raw = subprocess.check_output(
            ["zstd", "-dc", str(ROOT / "scores.csv.zst")], timeout=10, text=True
        )
        rows = list(csv.DictReader(io.StringIO(raw)))
        self.assertEqual(len(rows), len(self.data["models"]))
        for csv_row, model in zip(rows, self.data["models"], strict=True):
            self.assertEqual(csv_row["id"], model["id"])
            self.assertEqual(csv_row["source"], model["source"])
            self.assertEqual(csv_row["effort"], model["effort"])
            self.assertIn(
                model["effort"],
                {"default", "unknown", "low", "medium", "high", "xhigh"},
            )
            if model["source"] == "paper":
                self.assertEqual(model["effort"], "unknown")
            self.assertEqual(csv_row["complete"], str(model["complete"]))
            for k in ("planned", "done", "valid", "cp", "ot", "hs"):
                self.assertEqual(int(csv_row[k]), model[k])
