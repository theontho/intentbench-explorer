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
        from analyze_regrade import POSITIVE, analyze
        from historical_regrade import JUDGES, jobs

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

    def test_resume_and_pair_counts(self) -> None:
        from analyze_regrade import POSITIVE, compare
        from historical_regrade import JUDGES, grades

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
        from historical_regrade import EXCLUDE, cohort

        rows = cohort()
        self.assertEqual(len(rows), 589)
        self.assertEqual(sum(r["silent"] for r in rows.values()), 433)
        self.assertEqual(sum(r["valid"] and r["early"] for r in rows.values()), 217)
        self.assertFalse({r["case"] for r in rows.values()} & EXCLUDE)
