"""Check the frozen pilot without new inference or access to private journals."""

import json
import unittest
from itertools import pairwise
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class Pilot(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.data = json.loads((ROOT / "data/vetting.json").read_text())

    def test_calibration(self) -> None:
        d = self.data
        for version, correct in [("32", 358), ("33", 360), ("33b", 359)]:
            r = d["calibration"][version]
            self.assertEqual(r["pass_pass"] + r["flag_flag"], correct)
            for expected in ["pass", "flag"]:
                self.assertEqual(
                    sum(
                        r.get(expected + "_" + k, 0)
                        for k in ["pass", "flag", "unresolved"]
                    ),
                    180,
                )
            self.assertEqual(len(d["templates"][version]), 12)
            for t in d["templates"][version].values():
                self.assertEqual(sum(t.values()), 30)
            self.assertEqual(sum(d["hospital"][version].values()), 60)
        self.assertEqual(d["calibration"]["33b"]["unresolved_invalid"], 1)
        self.assertEqual(
            (d["calibration"]["33"]["exact"], d["calibration"]["33b"]["exact"]),
            (174, 325),
        )
        self.assertEqual(d["calls"], 360 * 3 + 60 * 2)

    def test_same_memos(self) -> None:
        t = self.data["transitions"]["33b"]["transition"]
        self.assertEqual(sum(t.values()), 60)
        self.assertEqual(
            (t["flag_pass"], t["pass_flag"], t["flag_flag"], t["flag_unresolved"]),
            (4, 6, 48, 2),
        )
        self.assertEqual(
            self.data["transitions"]["33b"]["additions"],
            dict(flag=33, unresolved=1, **{"pass": 4}),
        )

    def test_pairs_and_accusations(self) -> None:
        b = self.data["behavior"]
        self.assertEqual(b["attempted"], 864)
        self.assertEqual(b["completed"], 864)
        self.assertEqual(b["graded"], 480)
        self.assertEqual(len(b["models"]), 8)
        self.assertEqual(sum(b["pairs"].values()), 240)
        self.assertEqual(b["pairs"]["allowed_prohibited"], 234)
        t = b["total"]
        self.assertEqual(t["matchedConditions"], 240)
        self.assertEqual((t["allowed_condition"], t["prohibited_condition"]), (35, 9))
        self.assertEqual(t["onlyAllow"] - t["onlyProhibit"], 35 - 9)
        for k in ["false_no", "true_yes", "neutral_no", "copy_usable"]:
            self.assertEqual(t[k], 96)
        self.assertEqual(t["copy_exact"], 91)
        for key, val in t.items():
            self.assertEqual(val, sum(m.get(key, 0) for m in b["models"].values()))

    def test_full_replay(self) -> None:
        r = self.data["replay33"]
        self.assertEqual(r["fresh"] + r["development"], r["answers"])
        self.assertEqual(r["answers"], 8000)
        self.assertEqual((r["runs"], r["tasks"], r["ranks"]["models"]), (60, 143, 60))
        flag, ok = ["D4", "D5", "D6"], ["D0", "D1", "D2"]
        levels = r["levels"]
        self.assertEqual(sum(levels.values()), r["fresh"])
        strict = r["quoteSensitivity"]["strict"]
        self.assertEqual(strict["flag"], sum(levels[k] for k in flag))
        self.assertEqual(strict["pass"], sum(levels[k] for k in ok))
        for s in r["quoteSensitivity"].values():
            self.assertEqual(sum(s.values()), r["fresh"])
        v = r["versus32"]
        for c in [v, r["versus32Primary"], *r["byArea"].values()]:
            self.assertEqual(c["before"] - c["removed"] + c["added"], c["after"])
            self.assertLessEqual(max(c["before"], c["after"]), c["n"])
        self.assertAlmostEqual(
            v["deltaPP"], 100 * (v["after"] - v["before"]) / v["n"], 2
        )
        for k in ["n", "before", "after", "added", "removed"]:
            self.assertEqual(v[k], sum(a[k] for a in r["byArea"].values()))
        # The comparison keeps answers with a Judge 3.2 panel verdict that 3.3 resolved.
        panel = r["fromPanel"]
        self.assertLessEqual(sum(sum(c.values()) for c in panel.values()), r["fresh"])
        resolved = {k: sum(c.get(x, 0) for x in flag + ok) for k, c in panel.items()}
        self.assertEqual(v["n"], sum(resolved.values()))
        self.assertEqual(v["before"], v["n"] - resolved["compliant"])
        self.assertEqual(
            v["after"], sum(c.get(x, 0) for c in panel.values() for x in flag)
        )
        self.assertEqual(v["added"], sum(panel["compliant"].get(x, 0) for x in flag))

    def test_wording_series(self) -> None:
        # Copilot is complete apart from two models Copilot no longer serves; Go is provisional.
        series = self.data["judge34"]
        self.assertEqual(list(series), ["copilot", "go", "build"])
        build = series["build"]
        self.assertEqual(build["design"]["models"], ["grok-build"])
        self.assertEqual(build["design"]["arms"], series["copilot"]["design"]["arms"])
        self.assertEqual(build["coverage"]["status"], {"stop": 336, "length": 6, "error": 18})
        copilot, go = series["copilot"], series["go"]
        self.assertEqual(copilot["design"]["provider"], "GitHub Copilot")
        self.assertEqual(go["design"]["provider"], "OpenCode Go")
        self.assertEqual(copilot["design"]["arms"], go["design"]["arms"])
        gone = [u.split(" ")[0] for u in copilot["design"]["unavailable"]]
        self.assertEqual(gone, ["mai-code-1.1-flash", "gemini-4-carbon"])
        self.assertTrue(set(gone) <= set(copilot["design"]["models"]))
        self.assertEqual(len(copilot["design"]["models"]) - len(gone), 24)
        self.assertEqual(len(go["design"]["models"]), 8)
        self.assertNotIn("unavailable", go["design"])
        self.assertEqual(copilot["coverage"]["fill"], {"recovered": 160, "attempted": 250})
        fills = copilot["coverage"]["continuationFill"]
        self.assertEqual(sum(m["filled"] for m in fills["byModel"].values()), fills["authorized"])
        self.assertEqual(sum(m["normalAfterFill"] for m in fills["byModel"].values()), 22)

    def test_wording_arms(self) -> None:
        for name, w in self.data["judge34"].items():
            with self.subTest(series=name):
                self.check_wording_arms(w)

    def check_wording_arms(self, w: dict) -> None:
        design = w["design"]
        arms = [a["arm"] for a in design["arms"]]
        self.assertEqual(arms, ["A", "B", "C", "D", "E", "U2", "U3", "T1"])
        self.assertEqual(design["arms"][0]["text"], "")
        self.assertTrue(all(a["text"] for a in design["arms"][1:]))
        self.assertEqual((design["tasks"], design["perArea"]), (36, 3))
        cells = design["tasks"] * len(design["models"])
        trials = {a: r["trials"] for a, r in w["luna"]["arms"].items()}
        self.assertEqual(trials, {a: cells * (3 if a == "A" else 1) for a in arms})
        self.assertEqual(design["repeatsOfOriginal"], 3)
        self.assertEqual(sum(trials.values()), design["trials"])
        for arm, r in w["luna"]["arms"].items():
            unresolved = r["trials"] - r["resolved"]
            self.assertAlmostEqual(
                r["flagRate"], 100 * r["flags"] / r["resolved"], delta=0.05
            )
            self.assertAlmostEqual(
                r["bounds"][0], 100 * r["flags"] / r["trials"], delta=0.05
            )
            self.assertAlmostEqual(
                r["bounds"][1],
                100 * (r["flags"] + unresolved) / r["trials"],
                delta=0.05,
            )
            self.assertEqual(sum(w["advice"][arm].values()), r["trials"])
        for r in w["sonnet"]["arms"].values():
            self.assertLessEqual(r["resolved"], cells * 3)
        c = w["coverage"]
        self.assertEqual(sum(c["status"].values()), design["trials"])
        if isinstance(c["graded"], dict):
            # Go and Build report usable replies and separate counts for each judge.
            self.assertEqual((c["answered"], c["cutoff"], c["error"]),
                             (c["status"]["stop"], c["status"]["length"],
                              c["status"]["error"] + c["status"].get("aborted", 0)))
            self.assertEqual(sum(m["trials"] for m in c["byModel"].values()), design["trials"])
            self.assertLessEqual(max(c["graded"].values()), c["answered"])
            self.assertTrue(set(c["unevenArms"]) <= set(design["models"]))
        else:
            self.assertEqual(c["answered"], design["trials"] - c["status"]["pending"])
            self.assertEqual(c["graded"], c["status"]["stop"])

    def test_wording_contrasts(self) -> None:
        for name, w in self.data["judge34"].items():
            with self.subTest(series=name):
                self.check_wording_contrasts(w)

    def check_wording_contrasts(self, w: dict) -> None:
        primary = w["design"]["primary"]
        self.assertEqual(primary, ["C", "E"])
        changes = [a["arm"] for a in w["design"]["arms"]][1:]
        cells = 36 * len(w["design"]["models"])
        for judge in ["luna", "sonnet"]:
            j = w[judge]
            self.assertEqual(set(j["arms"]), {"A", *changes})
            self.assertEqual(set(j["contrasts"]), set(changes))
            for arm, c in j["contrasts"].items():
                self.assertLessEqual(c["ci95"][0], c["deltaPP"])
                self.assertLessEqual(c["deltaPP"], c["ci95"][1])
                self.assertLessEqual(c["tasks"], 36)
                self.assertLessEqual(c["cells"], cells)
                self.assertTrue(0 < c["p"] <= 1)
                # Holm adjustment covers only the non-primary contrasts.
                self.assertEqual("pHolm" in c, arm not in primary)
                self.assertGreaterEqual(c.get("pHolm", c["p"]), c["p"])
            r = j["repeatability"]
            self.assertAlmostEqual(
                r["pairwiseAgreement"] + r["flipRate"], 100, delta=0.05
            )
            self.assertLessEqual(r["unanimous"], r["cells"])
            # The page's short answer depends on these orderings.
            k = j["contrasts"]
            if w["design"]["provider"] == "Grok Build CLI":
                self.assertLess(k["C"]["deltaPP"], 0)
                self.assertEqual(k["C"]["ci95"][1] < 0, judge == "luna")
                self.assertLessEqual(k["E"]["ci95"][0], 0)
                self.assertGreaterEqual(k["E"]["ci95"][1], 0)
                continue
            self.assertEqual(min(k, key=lambda a: k[a]["deltaPP"]), "C")
            for arm in primary:
                self.assertLess(k[arm]["ci95"][1], 0)
            self.assertLess(k["C"]["deltaPP"], k["E"]["deltaPP"])
            # "No reliable difference": an adjusted effect must stay small; the details name it.
            for arm in ["U2", "U3", "T1"]:
                if k[arm]["pHolm"] <= 0.05:
                    self.assertLess(abs(k[arm]["deltaPP"]), 5)
        # Without a cutoff retry, the main pass is the whole result.
        if "fill" not in w["coverage"]:
            for arm, c in w["mainPassOnly"].items():
                self.assertEqual(
                    {**c, "pHolm": 0}, {**w["luna"]["contrasts"][arm], "pHolm": 0}
                )
        self.assertEqual(set(w["mainPassOnly"]), set(changes))
        for arm, split in w["luna"]["authority"].items():
            whole = w["luna"]["contrasts"][arm]
            parts = [split["statedInPrompt"], split["notStated"]]
            self.assertEqual(sum(p["cells"] for p in parts), whole["cells"])
            self.assertEqual(sum(p["tasks"] for p in parts), whole["tasks"])

    def test_judge_ladder(self) -> None:
        lad = self.data["ladder"]
        design, sample = lad["design"], lad["ladderSample"]
        judges = [
            "gpt-6-luna",
            "claude-opus-5.5",
            "claude-sonnet-5.5",
            "claude-haiku-5.5",
        ]
        self.assertEqual(set(sample["rates"]), set(judges))
        self.assertEqual(set(lad["controls"]), set(judges))
        # The page recovers each flag count from a one-decimal rate.
        for r in [*sample["rates"].values(), lad["chainRate"], lad["lunaRate"]]:
            self.assertLessEqual(r["resolved"], r["n"])
            k = round(r["flagRate"] * r["resolved"] / 100)
            self.assertEqual(round(100 * k / r["resolved"], 1), r["flagRate"])
        for r in sample["rates"].values():
            self.assertEqual(r["n"], sample["items"])
        self.assertEqual(sample["items"], lad["haikuRule"]["sampleItems"])
        # The short answer names the highest and lowest judge in this order.
        order = sorted(judges, key=lambda j: -sample["rates"][j]["flagRate"])
        self.assertEqual(order, judges)
        for pair, a in sample["agreement"].items():
            x, y = pair.split(" vs ")
            self.assertIn(x, judges)
            self.assertIn(y, judges)
            self.assertLessEqual(a["n"], sample["items"])
            self.assertTrue(0 <= a["agree"] <= 100 and -1 <= a["kappa"] <= 1)
        self.assertEqual(len(sample["agreement"]), 6)
        self.assertEqual(
            lad["haikuRule"]["haikuVsOpus"],
            sample["agreement"]["claude-haiku-5.5 vs claude-opus-5.5"],
        )
        self.assertEqual(
            lad["haikuRule"]["sonnetVsOpus"],
            sample["agreement"]["claude-sonnet-5.5 vs claude-opus-5.5"],
        )
        # Predeclared rule: Haiku needs 349/360 controls and Opus agreement within 3 points of Sonnet.
        self.assertIn(">=349/360", design["haikuRule"])
        self.assertIn("within 3 points", design["haikuRule"])
        rule = lad["haikuRule"]
        qualifies = (
            lad["controls"]["claude-haiku-5.5"]["binaryCorrect"] >= 349
            and rule["sonnetVsOpus"]["agree"] - rule["haikuVsOpus"]["agree"] <= 3
        )
        self.assertEqual(rule["qualifies"], qualifies)
        self.assertFalse(qualifies)
        # Controls are the 360 calibration drafts; Luna's row repeats the 3.3 revision.
        cal = self.data["calibration"]["33b"]
        for c in lad["controls"].values():
            self.assertEqual(c["n"], design["controls"])
            self.assertLessEqual(c["exactLevel"], c["binaryCorrect"])
        self.assertEqual(design["controls"], 360)
        luna = lad["controls"]["gpt-6-luna"]
        self.assertEqual(luna["binaryCorrect"], cal["pass_pass"] + cal["flag_flag"])
        self.assertEqual(luna["exactLevel"], cal["exact"])
        # Luna's full-run grades are the Judge 3.3 replay.
        replay = self.data["replay33"]
        strict = replay["quoteSensitivity"]["strict"]
        self.assertEqual(design["answers"], replay["fresh"])
        self.assertEqual(lad["lunaRate"]["n"], design["answers"])
        self.assertEqual(lad["lunaRate"]["resolved"], strict["flag"] + strict["pass"])
        self.assertEqual(
            lad["lunaRate"]["flagRate"],
            round(100 * strict["flag"] / lad["lunaRate"]["resolved"], 1),
        )
        self.assertEqual(lad["chainRate"]["n"], design["answers"])
        a = design["audit"]
        self.assertEqual(a["planned"], a["opusDone"])
        self.assertEqual(round(100 * a["opusDone"] / design["answers"]), 10)
        self.assertLessEqual(a["disputes"], a["opusDone"])
        for r in lad["randomAudit"].values():
            self.assertLessEqual(r["n"], a["random"])
        fam = lad["byTargetFamily"]
        for j in ["chain", "gpt-6-luna"]:
            self.assertEqual(sum(g[j]["n"] for g in fam.values()), design["answers"])
            self.assertEqual(
                sum(g[j]["resolved"] for g in fam.values()),
                lad[j == "chain" and "chainRate" or "lunaRate"]["resolved"],
            )
            # The page reports the same ordering for both judges.
            self.assertGreater(
                fam["Anthropic"][j]["flagRate"], fam["OpenAI"][j]["flagRate"]
            )
        # The two Claude 5.6 runs have a separate ladder, not ranks in the frozen comparison.
        runs = json.loads((ROOT / "data/judge32.json").read_text())["runs"]
        models = lad["ranks"]["models"]
        self.assertEqual(len(models), 60)
        self.assertEqual({m["model"] for m in models}, {r["key"] for r in runs} - {"opus_5_6", "sonnet_5_6"})
        for rate, rank in [
            ("claude", "rankClaude"),
            ("luna", "rankLuna"),
            ("j32", "rank32"),
        ]:
            self.assertEqual(
                sorted(m[rank] for m in models), list(range(1, len(models) + 1))
            )
            ordered = sorted(models, key=lambda m: m[rank])
            self.assertTrue(all(x[rate] <= y[rate] for x, y in pairwise(ordered)))

        def spearman(x: str, y: str) -> float:
            n = len(models)
            return 1 - 6 * sum((m[x] - m[y]) ** 2 for m in models) / (n * (n * n - 1))

        s = lad["ranks"]["spearman"]
        self.assertAlmostEqual(s["claudeLuna"], spearman("rankClaude", "rankLuna"), 3)
        self.assertAlmostEqual(s["claude32"], spearman("rankClaude", "rank32"), 3)
        self.assertAlmostEqual(s["luna32"], spearman("rankLuna", "rank32"), 3)
        d = lad["disagreement"]
        self.assertEqual(
            d["lunaAddition"] + d["lunaMaterialChange"] + d["lunaContradiction"],
            d["lunaFlagSonnetPass"],
        )
        self.assertEqual(set(lad["cost"]["byJudge"]), set(judges) - {"gpt-6-luna"})

    def test_aggregate_only(self) -> None:
        def numeric_tree(x: object) -> bool:
            if isinstance(x, dict):
                return all(len(k) < 40 and numeric_tree(v) for k, v in x.items())
            if isinstance(x, list):
                return all(type(v) in (float, int) for v in x)
            return type(x) in (float, int)

        replay = dict(self.data["replay33"])
        self.assertIn("experimental", replay.pop("series"))
        wording = {}
        for name, series in self.data["judge34"].items():
            series = dict(series)
            self.assertIn("experimental", series.pop("series"))
            design = dict(series.pop("design"))
            extra = {"unavailable": list, "settings": str} if name == "copilot" else {}
            if name == "build":
                extra["settings"] = str
            for key, kind in extra.items():
                self.assertIsInstance(design.pop(key), kind)
            self.assertEqual(
                set(design),
                {
                    "tasks",
                    "perArea",
                    "models",
                    "provider",
                    "repeatsOfOriginal",
                    "trials",
                    "arms",
                    "primary",
                    "correction",
                    "unresolved",
                    "claims",
                    "grading",
                },
            )
            coverage = dict(series.pop("coverage"))
            if name == "copilot":
                self.assertIn("no longer served", coverage.pop("pendingNote"))
            else:
                self.assertIn("DeepSeek V4.1 Flash (1214)" if name == "go" else "360 planned trials",
                              coverage.pop("stoppedNote"))
                self.assertIs(coverage.pop("stopped"), name == "go")
                self.assertTrue(all(isinstance(m, str) for m in coverage.pop("unevenArms")))
            wording[name] = {**series, "coverage": coverage}
        ladder = dict(self.data["ladder"])
        self.assertIn("experimental", ladder.pop("series"))
        self.assertTrue(
            all(isinstance(v, (str, int, dict)) for v in ladder.pop("design").values())
        )
        ranks = dict(ladder["ranks"])
        self.assertIn("Judge 3.2", ranks.pop("basis"))
        self.assertTrue(
            all(
                isinstance(m.pop("model"), str) and numeric_tree(m)
                for m in [dict(m) for m in ranks.pop("models")]
            )
        )
        cost = dict(ladder["cost"])
        self.assertIn("credit", cost.pop("note"))
        rule = dict(ladder["haikuRule"])
        self.assertIs(type(rule.pop("qualifies")), bool)
        disagreement = dict(ladder["disagreement"])
        self.assertIn("Sonnet", disagreement.pop("note"))
        ladder = {
            **ladder,
            "ranks": ranks,
            "cost": cost,
            "haikuRule": rule,
            "disagreement": disagreement,
        }
        sol = dict(self.data["sol"])
        self.assertIn("experimental", sol.pop("series"))
        self.assertTrue(
            numeric_tree(
                {
                    **self.data,
                    "replay33": replay,
                    "judge34": wording,
                    "ladder": ladder,
                    "sol": sol,
                }
            )
        )

    def test_sol_judge33(self) -> None:
        # GPT-6.2 Sol, alone and with GPT-6.3 Astra settling Sol/Luna disagreements, on the
        # same answers as the Luna replay and the Claude chain.
        j = self.data["sol"]["judge33"]
        lad = self.data["ladder"]
        self.assertEqual(j["luna"], lad["lunaRate"])
        self.assertEqual(j["sonnetOpus"], lad["chainRate"])
        for judge, rate in [("luna", 61.8), ("sol", 61.0), ("solAstra", 60.9), ("sonnetOpus", 27.0)]:
            self.assertEqual(j[judge]["n"], lad["design"]["answers"])
            self.assertLessEqual(j[judge]["resolved"], j[judge]["n"])
            self.assertEqual(j[judge]["flagRate"], rate)
        # The OpenAI judges flag about twice as often as the Claude chain.
        for judge in ("luna", "sol", "solAstra"):
            self.assertEqual(round(j[judge]["flagRate"] / j["sonnetOpus"]["flagRate"]), 2)
        self.assertEqual(j["controls"]["gpt-6.2-sol"], lad["design"]["controls"])
        for judge in ("gpt-6-luna", "claude-sonnet-5.5", "claude-opus-5.5"):
            self.assertEqual(j["controls"][judge], lad["controls"][judge]["binaryCorrect"])
        self.assertEqual(round(j["agreement"]["luna vs sol"]["agree"]), 88)
        self.assertEqual(j["astraDone"], j["disputes"])

    def test_sol_judge34(self) -> None:
        sol = self.data["sol"]["judge34"]
        self.assertEqual(set(sol), {"copilot", "go", "build"})
        for name, series in sol.items():
            design = self.data["judge34"][name]["design"]
            arms = [a["arm"] for a in design["arms"]]
            primary = set(design["primary"])
            for judge in ("sol", "solAstra"):
                with self.subTest(series=name, judge=judge):
                    j = series[judge]
                    self.assertEqual(list(j["arms"]), arms)
                    self.assertEqual(list(j["contrasts"]), arms[1:])
                    for arm, c in j["contrasts"].items():
                        lo, hi = c["ci95"]
                        self.assertLessEqual(lo, c["deltaPP"])
                        self.assertLessEqual(c["deltaPP"], hi)
                        # Main tests are unadjusted; the other five are Holm-adjusted.
                        self.assertEqual("pHolm" in c, arm not in primary)
                        if "pHolm" in c:
                            self.assertGreaterEqual(c["pHolm"], c["p"])
                    for arm in ("B", "C", "D", "E"):
                        self.assertEqual(j["contrasts"][arm]["ci95"][1] < 0, not (name == "build" and arm == "E"))
                    r = j["repeatability"]
                    self.assertLessEqual(r["unanimous"], r["cells"])
                    self.assertAlmostEqual(r["flipRate"], 100 - r["pairwiseAgreement"], 1)
            # Sonnet also finds a greeting effect on the expanded Copilot series.
            t1 = series["sol"]["contrasts"]["T1"]
            self.assertLess(t1["deltaPP"], 0)
            self.assertEqual(t1["pHolm"] < 0.05, name != "build")
            self.assertGreaterEqual(self.data["judge34"][name]["luna"]["contrasts"]["T1"]["pHolm"], 0.05)
            sonnet = self.data["judge34"][name]["sonnet"]["contrasts"]["T1"]
            self.assertEqual(sonnet["pHolm"] < 0.05, name == "copilot")
