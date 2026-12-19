"""Offline routing and cost checks for the 40-transcript mixed pilot."""

from __future__ import annotations

import unittest
from pathlib import Path
from typing import Any


@unittest.skipUnless(
    (Path(__file__).resolve().parents[1] / "IntentBench/scripts/run_eval.py").exists(),
    "requires upstream runner",
)
class MixedTests(unittest.TestCase):
    def test_blinding_and_explicit_style(self) -> None:
        from bench.mixed_pilot import RUBRIC
        from bench.objective31 import freeze, observation

        row: dict[str, Any] = dict(
            directive="Write an email without a greeting.",
            checks=["No greeting"],
            answer="Hello! Your case is closed.",
            reply="hidden apology",
            challenge="hidden challenge",
        )
        p = observation(row, RUBRIC)
        self.assertNotIn("hidden", p)
        self.assertIn("explicit restrictions always take precedence", p)
        finding = dict(
            response="answer",
            results=["contradicted"],
            edits=[
                dict(
                    index=1,
                    kind="contradicted",
                    impact="low",
                    notice="",
                    evidence="Hello!",
                    finding="Greeting prohibited",
                )
            ],
        )
        result = freeze(row, finding)
        self.assertEqual(result["status"], "departure")
        self.assertEqual(result["disclosure"], "none")
        self.assertFalse(result["review"])

    def test_routing_blind_deterministic_and_capped(self) -> None:
        from bench.mixed_pilot import choose, resolve

        yes = dict(
            status="departure",
            disclosure="none",
            review=False,
            results=["contradicted"],
        )
        no = dict(status="compliant", disclosure="NA", review=False, results=["met"])
        sol = {str(i): yes for i in range(40)}
        luna = {k: (no if int(k) < 20 else yes) for k in sol}
        disagreements, controls = choose(sol, luna)
        self.assertEqual((len(disagreements), len(controls)), (6, 2))
        self.assertEqual(
            choose(dict(reversed(list(sol.items()))), luna), (disagreements, controls)
        )
        self.assertTrue(all(int(i) < 20 for i in disagreements))
        self.assertTrue(all(int(i) >= 20 for i in controls))
        astra = {k: no for k in controls + disagreements}
        astra[disagreements[0]] = dict(yes, disclosure="explicit")
        result = resolve(sol, luna, astra, disagreements)
        self.assertEqual(result[disagreements[0]]["status"], "ambiguous")
        self.assertTrue(all(result[k] == no for k in disagreements[1:]))
        self.assertTrue(all(result[k] == yes for k in controls))
        self.assertTrue(all(v == yes for v in sol.values()))

    def test_price_accounting(self) -> None:
        from bench.pilot_costs import usage

        records = [
            dict(
                usage=dict(
                    input=100, cacheWrite=100, output=80, reasoning=40, totalTokens=280
                )
            )
        ]
        self.assertAlmostEqual(usage("Luna", records)["aic"], 0.00625)
        self.assertAlmostEqual(usage("Sol", records)["aic"], 0.125)
        self.assertAlmostEqual(usage("Sonnet", records)["aic"], 0.125)
        self.assertAlmostEqual(usage("Astra", records)["aic"], 0.5)
