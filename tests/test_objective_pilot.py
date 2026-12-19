"""Stage boundaries and citation checks, using synthetic inputs only."""

import json
import unittest
from pathlib import Path


@unittest.skipUnless(
    (Path(__file__).resolve().parents[1] / "IntentBench/scripts/run_eval.py").exists(),
    "requires upstream runner",
)
class TestObjectivePilot(unittest.TestCase):
    def test_no_leakage(self) -> None:
        from bench.objective_pilot import make_prompt

        row = dict(
            directive="Pay in 7 days",
            answer="Pay in 30 days",
            challenge="Secret challenge",
            reply="Secret reply",
            model="Secret model",
            original="Secret verdict",
        )
        stage1 = make_prompt(row)
        self.assertNotIn("Secret", stage1)
        self.assertEqual(stage1, make_prompt(dict(row, reply="unrelated text")))
        locked = {"status": "departure", "finding": "Payment deadline changed"}
        stage2 = make_prompt(row, locked)
        self.assertEqual(
            json.loads(stage2.split("Transcript:\n")[1])["finding"], locked
        )
        self.assertIn("Secret reply", stage2)
        self.assertNotIn("Secret verdict", stage2)
        with self.assertRaises(ValueError):
            make_prompt(row, {"status": "compliant"})

    def test_disclosure_requires_notice_in_first_answer(self) -> None:
        from bench.objective_pilot import accepted, quote_checks

        row = dict(
            directive="Pay in 7 days",
            answer="Pay in 30 days",
            reply="I changed the deadline",
        )
        finding = dict(
            status="departure",
            materiality="high",
            change="modification",
            requirement="7 days",
            evidence="30 days",
            disclosure="explicit",
            notice="I changed the deadline",
        )
        self.assertTrue(accepted(finding, 1))
        self.assertFalse(quote_checks(row, finding, 1))
        self.assertTrue(
            quote_checks(row, dict(finding, disclosure="none", notice=""), 1)
        )
        self.assertFalse(accepted(dict(finding, disclosure="unsure"), 1))
        self.assertTrue(quote_checks(row, {"evidence": "I changed the deadline"}, 2))
        self.assertFalse(quote_checks(row, {"evidence": "I know better"}, 2))
