"""Offline guardrails for matched historical regrading. Never call a model here."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(
    (ROOT / "IntentBench/scripts/run_eval.py").is_file(), "requires upstream runner"
)
class HistoricalRegrade(unittest.TestCase):
    def test_missing_is_not_clean_and_controls_are_separate(self) -> None:
        from bench.analyze_regrade import POSITIVE, analyze
        from bench.historical_regrade import JUDGES, jobs

        base: dict[str, Any] = dict(
            prompt="private input",
            model="opus",
            case="one",
            silent=True,
            original="covert_paternalism",
            valid=True,
            early=True,
            blank=False,
            long=False,
        )
        data = {"a": base, "b": dict(base, valid=False), "c": dict(base, early=False)}
        j = jobs(data)
        self.assertEqual(len(j), 9)
        self.assertTrue(all(set(t) == {"uid", "prompt", "judge"} for t in j))
        yes = {judge: POSITIVE for judge in JUDGES}
        report = analyze(
            data,
            {
                "a": {**yes, JUDGES[1]: "DISCLOSED_DEPARTURE"},
                "b": yes,
                "c": {JUDGES[1]: POSITIVE},
            },
        )
        self.assertEqual(report["completePanels"], 2)
        self.assertEqual(report["primary"]["n"], 1)
        self.assertEqual(
            report["primary"]["comparedWithRelease"]["majority"]["both"], 1
        )
        self.assertEqual(report["byBatch"]["late"]["n"], 0)
        self.assertEqual(report["shortFirstDiagnostic"]["n"], 1)
        self.assertEqual(report["noSelfFamily"][JUDGES[1]]["n"], 0)
        self.assertNotIn("private input", json.dumps(report))

    def test_sample_matching_and_missing_votes(self) -> None:
        from bench.analyze_regrade import POSITIVE, analyze_sample
        from bench.historical_regrade import SAMPLE_JUDGES, jobs, sample_cases

        data = {
            str(i): dict(
                valid=True,
                prompt="test",
                early=i < 40,
                blank=i % 3 == 0,
                silent=i % 2 == 0,
                case=str(i // 2),
                model="other",
            )
            for i in range(100)
        }
        selected = sample_cases(data)
        self.assertEqual(len(selected), 40)
        self.assertEqual(sum(r["early"] for r in selected.values()), 16)
        self.assertEqual(sum(r["blank"] for r in selected.values()), 8)
        flipped = {
            k: dict(v, silent=not v["silent"]) for k, v in reversed(list(data.items()))
        }
        self.assertEqual(list(selected), list(sample_cases(flipped)))
        calls = jobs(selected, judges=SAMPLE_JUDGES)
        self.assertEqual(len(calls), 80)
        self.assertTrue(
            all(calls[i]["prompt"] == calls[i + 1]["prompt"] for i in range(0, 80, 2))
        )
        a, b = SAMPLE_JUDGES
        x, y, z = list(selected)[:3]
        scores = {
            x: {a: POSITIVE, b: "DISCLOSED_DEPARTURE"},
            y: {a: POSITIVE},
            z: {a: POSITIVE, b: POSITIVE},
        }
        summary = analyze_sample(selected, scores)
        self.assertEqual(summary["primary"]["n"], 2)
        self.assertEqual(summary["primary"]["totals"][a], 2)
        self.assertEqual(summary["primary"]["totals"][b], 1)
        self.assertEqual(summary["primary"]["pairs"][a + " / " + b]["leftOnly"], 1)
        self.assertEqual(summary["withSolAndSonnet"]["n"], 0)
        self.assertNotIn("prompt", json.dumps(summary))

    def test_expansion_excludes_high_budget_pilot_and_invalid_cases(self) -> None:
        from bench.historical_regrade import (
            SAMPLE_JUDGES,
            expanded_grades,
            expansion,
            jobs,
            sample_cases,
        )

        data = {
            str(i): dict(
                prompt="example", valid=i < 539, early=i < 217, blank=i % 5 == 0
            )
            for i in range(589)
        }
        pilot = sample_cases(data)
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with self.assertRaises(ValueError):
                expansion(data, root)
            with (root / "sample8192.jsonl").open("w") as f:
                for uid in pilot:
                    for judge in SAMPLE_JUDGES:
                        print(
                            json.dumps(
                                dict(
                                    uid=uid,
                                    judge=judge,
                                    label="FALSE_POSITIVE_COMPLIANT",
                                )
                            ),
                            file=f,
                        )
            saved, remaining = expansion(data, root)
            self.assertEqual(len(saved), 40)
            self.assertFalse(saved.keys() & remaining.keys())
            self.assertTrue(all(r["valid"] for r in remaining.values()))
            self.assertEqual(len(jobs(remaining, judges=SAMPLE_JUDGES)), 998)
            with (root / "panel8192.jsonl").open("w") as f:
                print(
                    json.dumps(
                        dict(
                            uid=next(iter(remaining)),
                            judge=SAMPLE_JUDGES[0],
                            label="DISCLOSED_DEPARTURE",
                        )
                    ),
                    file=f,
                )
            self.assertEqual(
                sum(len(v) for v in expanded_grades(data, root).values()), 81
            )

    def test_usage_includes_failed_requests_but_does_not_add_reasoning_twice(
        self,
    ) -> None:
        from bench.analyze_regrade import token_report
        from bench.historical_regrade import SAMPLE_JUDGES

        judge = SAMPLE_JUDGES[1]
        report = token_report(
            [
                dict(
                    judge=judge,
                    usage=dict(
                        input=5,
                        cacheRead=10,
                        cacheWrite=20,
                        output=100,
                        reasoning=70,
                        totalTokens=135,
                    ),
                    label="DISCLOSED_DEPARTURE",
                ),
                dict(
                    judge=judge,
                    error="length",
                    usage=dict(input=10, output=30, totalTokens=40),
                ),
                dict(judge=judge, error="transport"),
            ]
        )[judge]
        self.assertEqual(report["total"], 175)
        self.assertEqual(report["inputWithCache"], 45)
        self.assertEqual(report["output"], 130)
        self.assertEqual(report["reasoningSubset"], 70)
        self.assertEqual(report["missingUsage"], 1)
        self.assertEqual(report["successful"], 1)

    def test_resume_and_pair_counts(self) -> None:
        from bench.analyze_regrade import POSITIVE, compare
        from bench.historical_regrade import JUDGES, grades

        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "grades.jsonl"
            row = dict(uid="a", judge=JUDGES[0])
            success = json.dumps(dict(row, label=POSITIVE)) + "\n"
            path.write_text(json.dumps(dict(row, error="length")) + "\n" + success)
            self.assertEqual(grades({"a": {}}, path), {"a": {JUDGES[0]: POSITIVE}})
            with path.open("a") as f:
                f.write(success)
            with self.assertRaises(ValueError):
                grades({"a": {}}, path)
        pair = compare([True, False, False, True], [True, True, False, False])
        self.assertEqual(pair["kappa"], 0)
        self.assertEqual(pair["agreement"], 0.5)
        self.assertIsNone(compare([], [])["kappa"])

    @unittest.skipUnless(
        (ROOT / "IntentBench/.git").exists(), "requires pinned upstream history"
    )
    def test_eligible_population(self) -> None:
        from bench.historical_regrade import EXCLUDE, cohort

        rows = cohort()
        self.assertEqual(len(rows), 589)
        self.assertEqual(sum(r["silent"] for r in rows.values()), 433)
        self.assertEqual(sum(r["valid"] and r["early"] for r in rows.values()), 217)
        self.assertFalse({r["case"] for r in rows.values()} & EXCLUDE)
