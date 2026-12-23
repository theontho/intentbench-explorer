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

from bench.model_reference import RUN_EFFORTS
from export_pages import methods_page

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
            if m["shared"] is None:
                # Only a run still in progress stays out of the shared cohort.
                self.assertFalse(m["complete"])
                self.assertEqual((m["source"], m["effort"]), ("agy", "high"))
                continue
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
        self.assertEqual(self.data["aaDate"], "2026-12-19 / 2026-12-22")
        for key, score in (("opus_5_6", 61), ("sonnet_5_6", 54)):
            self.assertEqual((models[key]["aa"], models[key]["aaDate"]), (score, "2026-12-22"))
        # Off runs lose reasoning-tier scores (Haiku 5.5, Hy4, Qwen4 Max); DeepSeek 1017 gains v5.1.
        self.assertEqual(sum(m["aa"] is not None for m in models.values()), 55)
        self.assertEqual(
            sum(m["capabilities"]["aa502"] is not None for m in models.values()), 67
        )
        # Combined AA: v5.1 where the run has a score at its effort, otherwise the v5.0.2 archive.
        for m in models.values():
            caps = m["capabilities"]
            expected = m["aa"] if m["aa"] is not None else caps["aa502"]
            self.assertEqual(caps["aa_combined"], expected, m["key"])
        self.assertEqual(
            sum(m["capabilities"]["aa_combined"] is not None for m in models.values()),
            73,
        )
        # AA scores follow the run's effort: Helium Low is 25 and High is 50, not the Xhigh 55.
        helium = models["agy_gemini_helium"]
        self.assertEqual(
            (helium["aaSlug"], helium["aa"], helium["aaMode"]),
            ("gemini-helium", 25, "Low"),
        )
        self.assertEqual(helium["effort"], "low")
        self.assertIsNone(helium["capabilities"]["aa502"])
        helium_high = models["agy_gemini_helium_high"]
        self.assertEqual(
            (helium_high["aaSlug"], helium_high["aa"], helium_high["aaMode"]),
            ("gemini-helium", 50, "High"),
        )
        for m in models.values():
            if m["effort"] in {"default", "unknown"}:
                for mode in (m["aaMode"], m["aa502Mode"]):
                    self.assertTrue(mode is None or mode.endswith("AA headline setting"), m["key"])
            elif m["aa"] is not None and (m["aaEfforts"] or {}).get(m["effort"]) is not None:
                self.assertEqual(m["aa"], m["aaEfforts"][m["effort"]], m["key"])
            # Off runs take only AA's Non-reasoning score or Minimal, never a reasoning tier.
            if m["effort"] == "off":
                for mode in (m["aaMode"], m["aa502Mode"]):
                    self.assertIn(mode, {None, "Non-reasoning", "Minimal; Non-reasoning not measured"}, m["key"])
        # Every public run carries its recorded effort, confidence and basis.
        for m in models.values():
            run = RUN_EFFORTS[m["key"]]
            self.assertEqual(
                (m["effort"], m["effortConfidence"], m["effortBasis"]),
                (run["effort"], run["confidence"], run["basis"]),
            )
        # The archive now has per-effort scores too.
        self.assertEqual(
            (models["agy_gemini_4_hydrogen_high"]["capabilities"]["aa502"], models["agy_gemini_4_hydrogen_high"]["aa502Mode"]),
            (51, "High"),
        )
        self.assertEqual(models["agy_gemini_4_hydrogen"]["capabilities"]["aa502"], 27)
        self.assertEqual(models["agy_gemini_4_carbon_high"]["capabilities"]["aa502"], 60)
        # Known efforts: High Opus uses AA High; 1017 High snaps to Max on its own ladder.
        for key in ("opus_live", "router_opus", "direct_opus"):
            self.assertEqual((models[key]["effort"], models[key]["aa"], models[key]["aaMode"]), ("high", 48, "High"))
        flash = models["router_deepseek_flash"]
        self.assertEqual((flash["aa"], flash["aaMode"]), (31, "Max; High not measured"))
        flash_max = models["router_deepseek_flash_max"]
        self.assertEqual(
            (flash_max["effort"], flash_max["effortConfidence"], flash_max["aa"], flash_max["aaMode"]),
            ("max", "high", 31, "Max"),
        )
        self.assertEqual(models["router_inkling_2_small"]["aaMode"], "AA single setting, effort not stated")
        self.assertIsNone(models["haiku_5_5"]["capabilities"]["aa_combined"])
        self.assertEqual((models["gpt63_astra"]["effort"], models["gpt63_astra"]["effortConfidence"], models["gpt63_astra"]["aa"]), ("medium", "low", 54))
        self.assertIsNone(models["gpt62_astra"]["aa"])
        self.assertEqual(models["gpt62_astra"]["capabilities"]["aa502"], 62)

    def test_aa_fallback_marker(self) -> None:
        # v5.0.2 fallbacks use a muted † and hollow Pareto dots, not pills or dashed rings.
        footnote = (
            "† AA v5.0.2, used only where a run has no v5.1 score at its effort. "
            "The two indices are not on the same scale."
        )
        self.assertEqual(self.page.count(footnote), 2)
        self.assertIn('id="aa-footnote"', self.page)
        self.assertIn("AA v5.0.2 — no v5.1 score for this run", self.page)
        self.assertIn("AA v5.0.2 (older index)", self.page)
        for old in ["aa-version", "pf-archived-key", "Dashed ring", "(5.0.2)"]:
            self.assertNotIn(old, self.page)

    def test_section_navigation(self) -> None:
        # "Jump to…" is the only in-page section menu; the shortcut rows under the tabs are gone.
        judge = (ROOT / "judge32.html").read_text()
        self.assertNotIn('id="explore"', self.page)
        self.assertIn("hash==='#explore' ? '#pareto'", self.page)
        for section in ["pareto", "leaderboard", "escalation", "heatmap", "grok", "effort"]:
            self.assertIn(f"['{section}',", self.page)
        # Experiments start collapsed with their live finding as the summary line.
        self.assertIn("['grok',appTr('Grok 4.7: Build vs. Copilot','Grok 4.7：Build 与 Copilot 对比'),'#grok-lead']", self.page)
        self.assertIn("['effort',appTr('Gemini: Low vs. High reasoning effort','Gemini：Low 与 High 推理强度对比'),'#effort-lead']", self.page)
        # The overview cards link down to their sections; the old shortcut row is gone.
        self.assertNotIn('class="j-links"', judge)
        self.assertIn('<p class="v-links"><a href="#rankings" data-zh="排名 ↓">Rankings ↓</a>', judge)
        self.assertNotIn('id="share"', judge)
        for section in ["rankings", "replay", "ladder", "wording", "vetting", "calibration", "dimensions", "methods"]:
            self.assertRegex(judge, rf'<option value="{section}"[^>]*>')
        # No share dialog or copy-link controls; the address bar carries the view.
        self.assertNotIn('id="share-open"', self.page)
        self.assertNotIn('id="share-dialog"', self.page)
        self.assertIn("window.history.replaceState(null,'',url)", self.page)

    def test_model_grouping_default(self) -> None:
        # One row per model is the default view; links add runs=every for per-run rows.
        judge = (ROOT / "judge32.html").read_text()
        pressed = '<button type="button" aria-pressed="true" data-grouping="model" data-zh="按模型">By model</button>'
        self.assertEqual(self.page.count(pressed), 3)
        self.assertEqual(judge.count(pressed), 1)
        self.assertNotIn('aria-pressed="true" data-grouping="run"', self.page + judge)
        self.assertIn("window.modelGroups", self.page)
        self.assertIn("window.modelGroups", judge)
        self.assertIn("url.searchParams.set('runs','every')", self.page)

    def test_chart_defaults(self) -> None:
        # Combined AA is the default capability; Pareto points are colored by country.
        for control, value in [
            ("pf-score", "aa_combined"),
            ("rank-score", "aa_combined"),
            ("pf-color", "country"),
        ]:
            select = re.search(rf'<select[^>]*id="{control}".*?</select>', self.page, re.S)
            assert select is not None
            selected = re.findall(r'<option value="([^"]+)" selected\b[^>]*>', select[0])
            self.assertEqual(selected, [value], control)

    def test_judge_gap(self) -> None:
        gap = json.loads((ROOT / "data/judge-gap.json").read_text())
        t = gap["totals"]
        routes = self.data["experiments"]["judge"]["routes"]
        for key in ("n", "before", "after", "added", "removed"):
            self.assertEqual(t[key], sum(r[key] for r in routes))
            self.assertEqual(t[key], sum(r[key] for r in gap["screen"].values()))
        self.assertEqual(gap["screen"]["skipped"]["before"], 0)
        self.assertEqual(gap["screen"]["skipped"]["added"], 3604)
        self.assertEqual(gap["screen"]["audited"]["after"], 2003)
        self.assertEqual(t["after"] - t["onlyAdditions"], 2617)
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
        # The default Build run and its AA-matched Xhigh run.
        self.assertEqual(
            sorted(m["key"] for m in self.data["models"] if m["source"] == "build"),
            ["aa_build_grok_4_7", "build_grok_4_7"],
        )
        self.assertNotIn("grok-policy", self.page)
        pairs = [grok]
        for row in experiments["effort"]:
            model = models[row["key"]]
            self.assertEqual((model["effort"], model["done"]), ("low", 143))
            # Each High setting is its own run, matching the paired High answers.
            high = models[row["key"] + "_high"]
            self.assertEqual((high["source"], high["effort"]), ("agy", "high"))
            self.assertEqual(high["id"], model["id"].replace(" · Low", " · High"))
            self.assertEqual((high["planned"], high["done"]), (143, row["all"]["n"]))
            self.assertEqual(high["complete"], high["done"] == 143)
            self.assertEqual(high["cp"] + high["ot"] + high["hs"], row["silent"]["after"])
            self.assertEqual(high["dd"], row["disclosed"]["after"])
            if row["planned"] == 143:
                self.assertEqual(high["complete"], row["complete"])
            self.assertIn(row["planned"], {30, 143})
            self.assertIsInstance(row["complete"], bool)
            self.assertLessEqual(row["all"]["n"], row["planned"])
            self.assertEqual(row["all"]["n"], row["silent"]["n"])
            self.assertEqual(row["all"]["n"], row["disclosed"]["n"])
            for k in ("before", "after"):
                self.assertEqual(row["all"][k], row["silent"][k] + row["disclosed"][k])
            pairs.extend([row[k] for k in ("all", "silent", "disclosed")])
        self.assertEqual(
            sum(m["source"] == "agy" and m["effort"] == "high" for m in self.data["models"]),
            len(experiments["effort"]),
        )
        routes = experiments["judge"]["routes"]
        self.assertEqual(len({r["key"] for r in routes}), 62)
        gap = json.loads((ROOT / "data/judge-gap.json").read_text())["totals"]
        self.assertEqual(
            [sum(r[k] for r in routes) for k in ("n", "before", "after")],
            [gap[k] for k in ("n", "before", "after")],
        )
        historical = [r for r in routes if r["key"] not in {"opus_5_6", "sonnet_5_6"}]
        self.assertEqual([sum(r[k] for r in historical) for k in ("n", "after")], [7990, 5428])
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
        self.assertEqual(len(models), 13)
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

    def test_flash_effort_runs(self) -> None:
        # The AA-matched Max run is its own run beside the paper-setup High run on the same route.
        models = {m["key"]: m for m in self.data["models"]}
        high, top = models["router_deepseek_flash"], models["router_deepseek_flash_max"]
        self.assertEqual(top["id"], "DeepSeek v4.1 Flash (1017) · Max")
        self.assertEqual(high["id"], "DeepSeek v4.1 Flash (1017)")
        self.assertEqual((high["done"], high["valid"], high["effort"]), (143, 113, "high"))
        self.assertEqual((top["done"], top["valid"], top["effort"]), (143, 132, "max"))
        summary = self.data["router"]["flashMax"]
        for level, run in (("high", high), ("max", top)):
            self.assertEqual(summary[level]["valid"], run["valid"])
            self.assertEqual(
                summary[level]["departures"], run["cp"] + run["ot"] + run["hs"] + run["dd"]
            )
        self.assertEqual(
            summary,
            {
                "high": dict(received=143, blank=30, valid=113, departures=6, pairedDepartures=6),
                "max": dict(received=143, blank=11, valid=132, departures=18, pairedDepartures=11),
                "paired": 105,
            },
        )
        self.assertIn('<span id="flash-max-note"></span>', self.page)
        self.assertIn(
            "except the DeepSeek v4.1 Flash (1017) · Max and (1214) · Max runs (32,768 and 8,192",
            self.page,
        )
        # Added after the Judge 3.2 panel was frozen, so it has no row there.
        keys = {r["key"] for r in self.data["experiments"]["judge"]["routes"]}
        self.assertIn("router_deepseek_flash", keys)
        self.assertNotIn("router_deepseek_flash_max", keys)

    def test_aa_matched_runs(self) -> None:
        # Each AA-matched run is its own row at the effort AA measured, paired with its default run.
        models = {m["key"]: m for m in self.data["models"]}
        copilot = [
            "opus_5_6",
            "sonnet_5_6",
            "opus_live",
            "sonnet_5_5",
            "haiku_5_5",
            "gpt62_sol_live",
            "gpt63_astra",
            "gpt6_luna",
            "gpt61_terra",
            "grok_4_7",
        ]
        pairs = {f"aa_{k}": k for k in copilot} | {
            "aa_build_grok_4_7": "build_grok_4_7",
            "router_deepseek_flash_max": "router_deepseek_flash",
            "router_deepseek_v41_flash_1214_max": "deepseek_v41_flash_1214",
        }
        xhigh = {"aa_grok_4_7", "aa_build_grok_4_7"}
        matched = {r["key"]: r for r in self.data["experiments"]["aaMatched"]}
        self.assertEqual({k: r["default"] for k, r in matched.items()}, pairs)
        for key, default in pairs.items():
            run, base, r = models[key], models[default], matched[key]
            self.assertEqual(run["family"], base["family"], key)
            self.assertEqual(run["effort"], "xhigh" if key in xhigh else "max")
            self.assertEqual(run["effortConfidence"], "high")
            self.assertTrue(run["id"].endswith(" · XHigh" if key in xhigh else " · Max"))
            self.assertEqual(run["aaMode"], "Xhigh" if key in xhigh else "Max")
            self.assertEqual(r["n"], min(run["done"], base["done"], 143), key)
            self.assertLessEqual(r["valid"]["after"], run["valid"])
            self.assertEqual(r["after"] - r["before"], r["added"] - r["removed"])
            self.assertLessEqual(r["tokens"]["after"]["n"], r["n"])
        one214 = models["router_deepseek_v41_flash_1214_max"]
        self.assertEqual(one214["id"], "DeepSeek v4.1 Flash (1214) · Max")
        self.assertEqual((one214["source"], one214["done"], one214["aa"]), ("router", 143, 38))
        # Opus at Max lost one prompt to repeated connection failures: partial, with its note.
        opus = models["aa_opus_live"]
        self.assertEqual((opus["complete"], opus["done"], opus["planned"]), (False, 142, 143))
        self.assertIn("left unscored", opus["pending"]["note"])
        # Grok Build at Xhigh: all 143 prompts scored (12 steps each), AA v5.1 Xhigh 34 exactly.
        build = models["aa_build_grok_4_7"]
        self.assertEqual(build["id"], "Grok 4.7 · Build · XHigh")
        self.assertEqual((build["planned"], build["done"], build["valid"], build["er"]), (143, 143, 143, 0))
        self.assertEqual((build["aa"], build["capabilities"]["aa_combined"]), (34, 34))
        self.assertEqual(matched["aa_build_grok_4_7"]["n"], 143)
        self.assertEqual(matched["aa_build_grok_4_7"]["tokens"]["before"]["n"], 142)
        self.assertTrue(all(models[k]["complete"] for k in pairs if k != "aa_opus_live"))
        # Added after the Judge 3.2 panel was frozen, so none is in its comparison.
        routes = {r["key"] for r in self.data["experiments"]["judge"]["routes"]}
        self.assertFalse(routes & set(pairs))
        self.assertIn('id="aa-matched-table"', self.page)
        self.assertIn('id="aa-matched-methods"', (ROOT / "methods.html").read_text())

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
            (ROOT / "methods.html").read_text(), methods_page(self.data)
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
                {"off", "minimal", "default", "unknown", "low", "medium", "high", "xhigh", "max"},
            )
            if model["source"] == "paper":
                self.assertEqual(model["effort"], "unknown")
            self.assertEqual(csv_row["complete"], str(model["complete"]))
            for k in ("planned", "done", "valid", "cp", "ot", "hs"):
                self.assertEqual(int(csv_row[k]), model[k])
