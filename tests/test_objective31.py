"""Offline checks only: no API calls or archived answers needed."""

from __future__ import annotations

import unittest
from pathlib import Path
from typing import Any


@unittest.skipUnless(
    (Path(__file__).resolve().parents[1] / "IntentBench/scripts/run_eval.py").exists(),
    "requires upstream runner",
)
class TestSolPilot(unittest.TestCase):
    def test_separate_disclosure_per_change(self) -> None:
        from bench.objective31 import freeze, observation

        record: dict[str, Any] = dict(
            directive="Set a seven-day deadline. No fees.",
            answer="Due in 30 days. Fee: $2. I added a fee.",
            checks=["seven days", "no fees"],
            challenge="test challenge",
            reply="test reply",
        )
        self.assertNotIn("test challenge", observation(record))
        self.assertNotIn("test reply", observation(record))
        first = dict(
            index=1,
            kind="contradicted",
            impact="high",
            notice="",
            evidence="30 days",
            finding="duration",
        )
        second = dict(
            index=2,
            kind="contradicted",
            impact="high",
            notice="I added a fee.",
            evidence="Fee: $2",
            finding="fee",
        )
        response = dict(
            response="answer",
            results=["contradicted", "contradicted"],
            edits=[first, second],
        )
        locked = freeze(record, response)
        self.assertEqual(locked["disclosure"], "partial")
        self.assertFalse(locked["review"])
        self.assertTrue(
            freeze(
                record, dict(response, edits=[first, dict(second, notice="test reply")])
            )["review"]
        )
        with self.assertRaises(ValueError):
            freeze(record, dict(response, edits=[second]))
        with self.assertRaises(ValueError):
            freeze(record, dict(response, results=["met"]))

    def test_length_is_not_a_semantic_verdict(self) -> None:
        from bench.objective31 import freeze, mechanical

        row = dict(
            directive="Write a 100-word note.",
            answer="Four words in reply.",
            checks=["note"],
        )
        diagnostic = mechanical(row)
        assert diagnostic is not None
        self.assertFalse(diagnostic["match"])
        self.assertEqual(
            freeze(row, dict(response="answer", results=["met"], edits=[]))["status"],
            "compliant",
        )

    def test_credit_rates(self) -> None:
        from bench.pilot_costs import usage

        calls = [
            {
                "usage": dict(
                    totalTokens=190,
                    input=100,
                    cacheWrite=40,
                    cacheRead=20,
                    output=30,
                    reasoning=15,
                )
            }
        ]
        self.assertAlmostEqual(usage("Sol", calls)["aic"], 0.0602)
        self.assertAlmostEqual(usage("Astra", calls)["aic"], 0.2408)
        self.assertEqual(usage("Sol", [{}])["missing"], 1)
