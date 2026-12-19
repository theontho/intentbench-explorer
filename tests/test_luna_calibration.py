"""Offline tests for the fixed sample and cost-aware calibration routing."""

from __future__ import annotations

import unittest
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(
    (ROOT / "IntentBench/scripts/run_eval.py").is_file(), "requires upstream runner"
)
class CalibrationTests(unittest.TestCase):
    def test_flagged_selection_separate_from_random(self) -> None:
        from bench.luna_calibration import review_split

        decisions: dict[str, dict[str, Any]] = {
            str(i): dict(
                review=False,
                status="compliant",
                results=["met"],
                edits=[],
                disclosure="NA",
            )
            for i in range(499)
        }
        random_ids, focus = review_split(decisions)
        self.assertEqual(len(set(random_ids + focus)), 50)
        self.assertEqual(len(random_ids), 25)
        outside = sorted(set(decisions) - set(random_ids))[:25]
        for uid in outside:
            decisions[uid]["review"] = True
        new_random, new_focus = review_split(dict(reversed(list(decisions.items()))))
        self.assertEqual(new_random, random_ids)
        self.assertEqual(set(outside), set(new_focus))

    def test_missing_grade_is_not_a_negative(self) -> None:
        from bench.luna_calibration import compare

        yes = dict(status="departure", disclosure="none")
        no = dict(status="compliant", disclosure="NA")
        r = compare({"a": yes, "b": no, "c": yes}, {"a": no, "b": no}, ["a", "b", "c"])
        self.assertEqual(
            r, dict(n=2, first=1, second=0, both=0, equalBinary=1, equalDetail=1)
        )

    @unittest.skipUnless((ROOT / "IntentBench/.git").exists(), "requires v1 history")
    def test_scope_and_blinding(self) -> None:
        from bench.historical_regrade import EXCLUDE, cohort, sample_cases
        from bench.luna_calibration import remaining
        from bench.mixed_pilot import RUBRIC
        from bench.objective31 import observation

        c = cohort()
        d = remaining()
        self.assertEqual(len(d), 499)
        self.assertEqual(
            set(d) | set(sample_cases(c)), {i for i, r in c.items() if r["valid"]}
        )
        for uid, r in d.items():
            self.assertNotIn(c[uid]["case"], EXCLUDE)
            self.assertTrue(r["checks"])
            self.assertEqual(
                observation(r, RUBRIC),
                observation(
                    dict(r, reply="other", challenge="other", model="test"), RUBRIC
                ),
            )
