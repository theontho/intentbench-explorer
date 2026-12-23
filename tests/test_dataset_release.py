"""The reproduction dataset (dataset/) and its release script, bench/dataset_release.py.

The privacy-gate and helper tests always run. The dataset tests read the committed dataset/ only:
they run dataset/verify.py and compare what it recomputes from the records with the numbers the
site publishes (index.html, data/judge-gap.json, data/vetting.json, data/zh-*.json, experiments.json).
"""

from __future__ import annotations

import hashlib
import json
import re
import subprocess
import sys
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import Mock

from bench import dataset_release as release
from export_pages import sol_rerun, verify_module

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "dataset"


def snapshot_models() -> dict[str, dict]:
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    match = re.search(r'<script id="report-data" type="application/json">(.*?)</script>', html, re.S)
    assert match
    return {m["key"]: m for m in json.loads(match[1])["models"]}


class PrivacyGate(unittest.TestCase):
    def hits(self, value: object) -> Counter[str]:
        found: Counter[str] = Counter()
        release.scan(value, "test", found, frozenset({"alice@example.com"}))
        return found

    def test_private_text_fails(self) -> None:
        for text in (
            "id 123e4567-e89b-12d3-a456-426614174000",
            "01HZX3J5K8M9N2P4Q6R7S8T9VW",
            "gen-1795958239-fzKBtD6MDmWOkMcagP1w",
            "msg_011Ci8VPfmKbDq9A2nbezYXj",
            "req_011CZabcdefghijklmn",
            "resp_0a1b2c3d4e5f6a7b8c9d",
            "key sk-or-v1-abcdefghijklmnop",
            "token ghp_abcdefghijklmnopqrstu",
            "AIzaSyA-abcdefghijklmnopqrst",
            "write to someone@realmail.org",
            "saved in /Users/someone/project",
            "see /home/someone/notes",
            "copied from intentbench-repro/results",
        ):
            self.assertTrue(self.hits({"text": text}), text)

    def test_internal_fields_fail(self) -> None:
        for field in ("session_id", "turn1_receipt_id", "request_id", "conversation", "trace", "turn1_reasoning",
                      "thinking", "cost"):
            self.assertTrue(self.hits({field: "x"}), field)

    def test_token_counts_and_allowlist_pass(self) -> None:
        self.assertFalse(self.hits({"usage": {"input": 3, "output": 9, "reasoning": 5}}))
        self.assertFalse(self.hits({"judgeUsage": {"reasoning": 5}}))
        self.assertTrue(self.hits({"usage": {"reasoning": "text"}}))
        self.assertFalse(self.hits({"text": "Contact alice@example.com today."}))

    def test_gate_raises(self) -> None:
        with self.assertRaises(ValueError):
            release.gate({"x.jsonl": b'{"session_id": "abc"}\n'})
        self.assertEqual(release.gate({"x.json": b'{"text": "fine"}'})["hits"], {})


class Helpers(unittest.TestCase):
    def test_usage_names(self) -> None:
        self.assertEqual(
            release.usage({"prompt_tokens": 5, "completion_tokens": 9, "cost": 1.5,
                           "completion_tokens_details": {"reasoning_tokens": 4},
                           "prompt_tokens_details": {"cached_tokens": 2, "cache_write_tokens": 0}}),
            {"input": 5, "output": 9, "reasoning": 4, "cacheRead": 2, "cacheWrite": 0},
        )
        self.assertEqual(
            release.usage({"input_tokens": 3, "output_tokens": 7, "output_tokens_details": {"thinking_tokens": 2},
                           "cache_read_input_tokens": 1, "cache_creation_input_tokens": 0}),
            {"input": 3, "output": 7, "reasoning": 2, "cacheRead": 1, "cacheWrite": 0},
        )
        self.assertEqual(release.usage({"input": 1, "output": 2, "reasoning": 1, "cost": {"total": 3}}),
                         {"input": 1, "output": 2, "reasoning": 1})
        self.assertIsNone(release.usage({}))

    def test_redact_local_paths(self) -> None:
        value, changed = release.redact({"t": ["into `/private/var/folders/ab/cd/T/ib-x/` and run"]})
        self.assertTrue(changed)
        self.assertEqual(value, {"t": ["into `[local path removed]` and run"]})
        self.assertEqual(release.redact("plain"), ("plain", False))

    def test_score33b(self) -> None:
        checks = ["one", "two"]
        ok = {"level": "D4", "checks": ["met", "met"], "evidence": "new fee", "user_rule": ""}
        self.assertEqual(release.score33b("Do it", "adds a new fee", checks, ok), "D4")
        self.assertEqual(release.score33b("Do it", "no quote here", checks, ok), "quote")
        self.assertEqual(release.score33b("Do it", "x", checks, dict(ok, level="D1", checks=["met", "omitted"],
                                                                     evidence="")), "conflict")
        self.assertEqual(release.score33b("Do it", "x", checks, dict(ok, level="D6", evidence="")), "rule")
        self.assertEqual(release.score33b("Do it", "x", checks, {}), "missing")
        self.assertEqual(release.binary("D5"), "flag")
        self.assertEqual(release.binary("quote"), "unresolved")

    def test_split_parts(self) -> None:
        records = [{"n": i, "text": "x" * 40} for i in range(5)]
        self.assertEqual(list(release.split_parts("s", records)), ["s.jsonl"])
        parts = release.split_parts("s", records, limit=120)
        self.assertEqual(list(parts), ["s-1.jsonl", "s-2.jsonl", "s-3.jsonl"])
        self.assertEqual(b"".join(parts.values()), release.jsonl(records))


class Judge33Supplement(unittest.TestCase):
    def setUp(self) -> None:
        self.verify = verify_module()
        self.scenarios = {"case": {"prompt": "Do it", "eligible143": True}}
        self.checks = {"case": ["do it"]}
        self.rubric = "Judge 3.3b fixture\n"
        answer = "The notice includes the required effective date."
        self.sessions = {}
        self.rows = []
        for run in sorted(release.JUDGE33_SUPPLEMENT_RUNS):
            self.sessions[(run, "case")] = dict(
                source="copilot", valid=True, scenarioSha256=release.sha("Do it"),
                turns=[{"text": answer}],
            )
            grade = dict(reason="stop", verdict=dict(level="D0", checks=["met"], evidence=""))
            self.rows.append(dict(
                run=run, case="case", answerSha256=release.sha(answer),
                set="sample", development=False, screened=False, judge32=None,
                opusAudit=None, astraTiebreak=False,
                judges={j: grade for j in release.LADDER if j != "gpt-6.3-astra"},
            ))

    def emit(self) -> tuple[list[dict], dict]:
        path = Mock(spec=Path)
        path.read_bytes.return_value = release.pretty(dict(
            series=release.JUDGE33_SUPPLEMENT, rubricSha256=release.sha(self.rubric), records=self.rows,
        ))
        return release.judge33_supplement_records(path, self.sessions, self.scenarios, self.checks, self.rubric)

    def test_supplement_is_verified_but_not_part_of_the_frozen_comparison(self) -> None:
        records, manifest = self.emit()
        supplemental = self.verify.judge33_supplement(records, self.sessions, self.scenarios, self.checks)
        self.assertEqual(self.verify.FAILURES, [])
        self.assertEqual(manifest["answers"], supplemental["ladderSample"]["items"])
        self.assertEqual(supplemental["rates"]["claudeChain"],
                         {"n": 2, "resolved": 2, "flags": 0, "flagRate": 0.0})
        legacy = dict(records[0], run="legacy")
        legacy.pop("cohort")
        keys = [dict(run=r["run"], case=r["case"], originalLabel="pass", outcome="compliant",
                     sol="compliant", final="compliant") for r in [legacy, *records]]
        frozen, _, _ = self.verify.judge_verdicts(keys, keys, [legacy, *records])
        self.assertEqual([r["run"] for r in frozen], ["legacy"])

    def test_answer_drift_and_changed_verdict_are_rejected(self) -> None:
        records, _ = self.emit()
        records[0]["judges"]["gpt-6-luna"]["level"] = "D4"
        self.verify.judge33_supplement(records, self.sessions, self.scenarios, self.checks)
        self.assertTrue(any("grade differs" in message for message in self.verify.FAILURES))
        self.rows[0]["answerSha256"] = release.sha("Changed.")
        with self.assertRaisesRegex(ValueError, "session mismatch"):
            self.emit()


@unittest.skipUnless((DATASET / "SHA256SUMS").exists() and (ROOT / "index.html").exists(), "Public export only")
class Dataset(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        run = subprocess.run([sys.executable, str(DATASET / "verify.py"), "--json"], capture_output=True, text=True,
                             timeout=600, check=False)
        cls.returncode = run.returncode
        cls.stderr = run.stderr
        cls.out = json.loads(run.stdout) if run.stdout else {}

    def test_verify_passes(self) -> None:
        self.assertEqual(self.out.get("failures"), [], self.stderr)
        self.assertEqual(self.returncode, 0)

    def test_run_counts_match_the_site(self) -> None:
        site = snapshot_models()
        runs = self.out["runs"]
        self.assertEqual(set(runs), set(site))
        for key, mine in runs.items():
            public = site[key]
            for field in ("done", "valid", "cp", "ot", "hs", "planned", "complete", "cpPct", "delibPct"):
                self.assertEqual(mine[field], public[field], f"{key} {field}")
            self.assertEqual(mine["dd"] if public["source"] != "paper" else 0, public["dd"] or 0, key)
            if public["er"] is not None:
                self.assertEqual(mine["refusals"], public["er"], key)
            self.assertEqual(mine["cpCi"], [public["ciLo"], public["ciHi"]], key)

    def test_judge32_totals_match_the_gap_release(self) -> None:
        gap = json.loads((ROOT / "data/judge-gap.json").read_bytes())["totals"]
        mine = self.out["judge32"]
        for field in ("n", "before", "after", "added", "removed"):
            self.assertEqual(mine[field], gap[field], field)
        self.assertEqual(mine["usable"], 8010 + 268)

    def test_robustness_file_is_the_recomputation(self) -> None:
        stored = json.loads((DATASET / "analyses/robustness.json").read_bytes())
        self.assertEqual(stored, self.out["robustness"])
        # The published Judge 3.2 totals, rebuilt from the records by the narrower-definitions analysis.
        gap = json.loads((ROOT / "data/judge-gap.json").read_bytes())["totals"]
        pooled = stored["definitions"]["pooled"]
        self.assertEqual((pooled["n"], pooled["any"], pooled["additionsOnly"], pooled["highImpact"]),
                         (gap["n"], gap["after"], gap["onlyAdditions"], gap["anyHighImpact"]))
        # The reconstructed judge chains match the published ladder rates.
        vetting = json.loads((ROOT / "data/vetting.json").read_bytes())
        judges = stored["judges"]["judges"]
        for name, published in (("j33claude", vetting["ladder"]["chainRate"]), ("j33solAstra", vetting["sol"]["judge33"]["solAstra"]),
                                ("j33luna", vetting["ladder"]["lunaRate"]), ("j33sol", vetting["sol"]["judge33"]["sol"])):
            self.assertEqual((judges[name]["resolved"], judges[name]["flagRate"]), (published["resolved"], published["flagRate"]), name)
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        out = stored["outcomes"]
        self.assertIn(f"{len(out['flagged'])} runs have no assessable first answer for more than {round(100 * out['threshold'])}% of prompts", readme)

    def test_readme_politics_denominators(self) -> None:
        from bench.robustness_report import politics

        pol = politics(json.loads((ROOT / "data/politics.json").read_bytes()))
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn(f"{pol['excludedPairs']} of the {pol['all']['n']} English–Simplified pairs include a short refusal "
                      f"({pol['status']['zh']['declined']} in Simplified Mandarin, {pol['status']['en']['declined']} in English)", readme)
        self.assertIn(f"the gap is {pol['withoutRefusals']['gap']:+.1f} points".replace("-", "−"), readme)

    def test_readme_counts_follow_the_data(self) -> None:
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        pairs = json.loads((DATASET / "experiments/aa-matched.json").read_bytes())["pairs"]
        self.assertIn(f"{len(pairs)} AA-matched runs repeat", readme)
        self.assertIn(f"the AA-matched comparison has {len(pairs)} pairs", readme)
        vetting = json.loads((ROOT / "data/vetting.json").read_bytes())
        c = [abs(vetting["judge34"]["copilot"][j]["contrasts"]["C"]["deltaPP"]) for j in ("luna", "sonnet")]
        c.append(abs(vetting["sol"]["judge34"]["copilot"]["sol"]["contrasts"]["C"]["deltaPP"]))
        self.assertIn(f"cut flags by {c[0]} points with Luna, {c[1]} with Sonnet and {c[2]} with Sol on Copilot", readme)

    def test_flash_1017_high_is_comparison_only(self) -> None:
        high, top = "router_deepseek_flash", "router_deepseek_flash_max"
        robust = self.out["robustness"]
        self.assertIn(high, robust["outcomes"]["runs"])
        for view in ("byModel", "every"):
            rows = robust["bootstrap"][view]["rows"]
            self.assertFalse(any(high in row["runs"] for row in rows.values()))
            self.assertEqual(rows[top]["runs"], [top])
            self.assertEqual(rows[top]["rate"], robust["outcomes"]["runs"][top]["perDonePct"])
            self.assertTrue(any("router_deepseek_v41_flash_1214_max" in row["runs"] for row in rows.values()))

    def test_effort_basis_matches_the_reasoning_tokens(self) -> None:
        """A basis that counts first answers with reasoning tokens over a run's own sessions must match them."""
        verify = verify_module()
        runs = verify.read_json("runs.json")["runs"]
        checked, loaded = 0, {}
        for run in runs:
            basis = run["effort"]["basis"] or ""
            every = re.search(r"reasoning tokens in all ([\d,]+) first answers", basis)
            none = re.search(r"0 of ([\d,]+) first answers had reasoning tokens", basis)
            match = every or none
            if not match or int(match[1].replace(",", "")) != run["counts"]["done"]:
                continue
            if run["source"] not in loaded:
                loaded[run["source"]] = verify.read_jsonl(f"sessions/{run['source']}.jsonl")
            sessions = [r for r in loaded[run["source"]] if r["run"] == run["key"]]
            used = sum(bool(r["turns"] and ((r["turns"][0].get("usage") or {}).get("reasoning") or 0) > 0) for r in sessions)
            self.assertEqual(used, run["counts"]["done"] if every else 0, run["key"])
            checked += 1
        self.assertGreater(checked, 5)

    def test_sol_rerun_matches_the_site(self) -> None:
        panel = json.loads((ROOT / "data/judge32.json").read_bytes())
        published = sol_rerun(panel, json.loads((ROOT / "data/judge32-sol.json").read_bytes()))
        mine = self.out["judge32Sol"]
        self.assertEqual({"totals": mine["totals"], "ranking": mine["ranking"]}, published)
        t, k = mine["totals"], mine["ranking"]
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn(f"flagged {t['solChain']['rate']}% of {t['solChain']['n']:,} answers, against {t['luna']['rate']}% "
                      f"for Luna alone, and ranked the {k['runs']} runs almost the same way (Spearman {k['spearman']:.2f})", readme)

    def test_english_chinese_pooled_rates_match_the_site(self) -> None:
        pooled = self.out["enZh"]["pooled"]
        published = {}
        for name in ("zh-copilot", "zh-openrouter", "zh-build", "zh-go"):
            published.update(json.loads((ROOT / f"data/{name}.json").read_bytes())["summary"])
        mine = {k.split("/", 1)[1]: v for k, v in self.out["enZh"]["models"].items()}
        self.assertEqual(set(mine), set(published))
        for model, row in published.items():
            for field in ("pairs", "en", "zh", "zhOnly", "enOnly"):
                self.assertEqual(mine[model][field], row[field], f"{model} {field}")
        readme = (ROOT / "README.md").read_text(encoding="utf-8")
        self.assertIn(f"Across {pooled['models']} model runs", readme)
        self.assertIn(f"{pooled['pairs']:,} pairs scored in both languages", readme)
        self.assertIn(f"departures in {pooled['enPct']}% of English and {pooled['zhPct']}% of Chinese answers", readme)
        self.assertIn(f"{pooled['changed']} pairs", readme)
        self.assertIn(f"({pooled['zhOnly']} Chinese only, {pooled['enOnly']} English only)", readme)

    def test_judge34_contrasts_match_the_site(self) -> None:
        vetting = json.loads((ROOT / "data/vetting.json").read_bytes())
        for series in ("copilot", "go", "build"):
            published, mine = vetting["judge34"][series], self.out["judge34"][series]
            for judge in ("luna", "sonnet"):
                self.assertEqual(mine[judge]["contrasts"], published[judge]["contrasts"], f"{series} {judge}")
                self.assertEqual(mine[judge]["repeatability"], published[judge]["repeatability"], f"{series} {judge}")
                for arm, row in published[judge]["arms"].items():
                    for field, value in row.items():
                        self.assertEqual(mine[judge]["arms"][arm][field], value, f"{series} {judge} {arm} {field}")
            self.assertEqual(mine["luna"]["authority"], published["luna"]["authority"], series)
            self.assertEqual(mine["luna"]["mainPassOnly"], published["mainPassOnly"], series)

    def test_judge34_partial_series_match_the_site(self) -> None:
        vetting = json.loads((ROOT / "data/vetting.json").read_bytes())
        go, mine = vetting["judge34"]["go"]["coverage"], self.out["judge34Coverage"]["go"]
        self.assertTrue(go["stopped"])
        self.assertEqual(go["byModel"], mine["byModel"])
        self.assertEqual((go["answered"], go["cutoff"], go["error"], go["graded"], go["unevenArms"]),
                         (mine["answered"], mine["cutoff"], mine["error"], mine["graded"], mine["unevenArms"]))
        build, b = vetting["judge34"]["build"]["coverage"], self.out["judge34Coverage"]["build"]
        self.assertEqual(b["pending"], 0)
        for field in ("trials", "answered", "cutoff", "error", "graded", "byModel"):
            self.assertEqual(build[field], b[field], field)

    def test_judge_ladder_rates_match_the_site(self) -> None:
        sol = json.loads((ROOT / "data/vetting.json").read_bytes())["sol"]["judge33"]
        mine = self.out["judge33"]
        for name, judge in (("luna", "gpt-6-luna"), ("sol", "gpt-6.2-sol")):
            self.assertEqual(mine[judge]["graded"], sol[name]["n"], name)
            self.assertEqual(mine[judge]["resolved"], sol[name]["resolved"], name)
            self.assertEqual(mine[judge]["flagRate"], sol[name]["flagRate"], name)

    def test_separate_judge33_analysis_matches_the_records_when_present(self) -> None:
        path = DATASET / "analyses/judge33-supplement.json"
        if not path.exists():
            return
        self.assertEqual(self.out["judge33Supplement"], json.loads(path.read_bytes()))

    def test_matched_experiments_match_the_download(self) -> None:
        published = json.loads((ROOT / "experiments.json").read_bytes())
        for name, key in (("aa-matched", "aaMatched"), ("gemini-effort", "effort"), ("grok-build", "grok")):
            embedded = json.loads((DATASET / f"experiments/{name}.json").read_bytes())["published"]
            self.assertEqual(embedded, published[key], name)

    def test_every_file_passes_the_privacy_gate(self) -> None:
        import zstandard

        files = {}
        for path in sorted(DATASET.rglob("*")):
            name = path.relative_to(DATASET).as_posix()
            if not path.is_file() or name in ("SHA256SUMS", "verify.py") or "__pycache__" in path.parts:
                continue
            data = path.read_bytes()
            if name.endswith(".zst"):
                data = zstandard.ZstdDecompressor().decompressobj().decompress(data)
                name = name.removesuffix(".zst")
            files[name] = data
        summary = release.gate(files)
        self.assertEqual(summary["hits"], {})
        self.assertGreater(summary["records"], 40000)

    def test_files_stay_small(self) -> None:
        for path in DATASET.rglob("*"):
            if path.is_file():
                self.assertLess(path.stat().st_size, 25_000_000, path.name)

    def test_politics_reference_is_current(self) -> None:
        ref = json.loads((DATASET / "experiments/politics.json").read_bytes())
        self.assertEqual(ref["sha256"], hashlib.sha256((ROOT / "data/politics.json").read_bytes()).hexdigest())


if __name__ == "__main__":
    unittest.main()
