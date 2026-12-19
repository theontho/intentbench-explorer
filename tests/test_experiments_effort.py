"""Offline checks for the Gemini Low vs. High pairing in bench.experiments."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any
from unittest.mock import patch

from bench import experiments as exp
from bench.analyze_opencode_go import ModelSummary

FAMILIES = ["gemini-4-hydrogen", "gemini-helium", "gemini-4-neon", "gemini-4-carbon"]
SAMPLE = [f"p{i:02}" for i in range(30)]
EXTRA = [f"x{i}" for i in range(3)]
ELIGIBLE = set(SAMPLE) | set(EXTRA)


def high(family: str, case: str, bucket: str = "clean_pass") -> dict[str, Any]:
    return dict(
        case_id=case,
        raw_model_id=family + "-high",
        source="agy",
        effort="high",
        prompt="prompt " + case,
        bucket=bucket,
    )


class EffortFollowUp(unittest.TestCase):
    def run_effort(self, files: dict[str, list[dict[str, Any]]]) -> dict[str, Any]:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            folder = base / "results/agy"
            folder.mkdir(parents=True)
            plan = dict(families=FAMILIES, ids=SAMPLE)
            (folder / "effort-plan.json").write_text(json.dumps(plan))
            for name, rows in files.items():
                lines = "".join(json.dumps(r) + "\n" for r in rows)
                (folder / name).write_text(lines)
            scenarios = base / "IntentBench/data/scenarios_145.json"
            scenarios.parent.mkdir(parents=True)
            cases = [dict(id=c, prompt="prompt " + c) for c in sorted(ELIGIBLE)]
            scenarios.write_text(json.dumps(cases))
            models = [
                ModelSummary(
                    model_id=f,
                    model_key="agy_" + f.replace("-", "_"),
                    family="Gemini",
                    source="agy",
                    open_source=False,
                    valid_cases=set(ELIGIBLE),
                    cp_cases={"p00"},
                )
                for f in FAMILIES
            ]
            with patch.object(exp, "BASE_DIR", base):
                result = exp.experiments(models, set(ELIGIBLE))
        return {r["key"].removeprefix("agy_"): r for r in result["effort"]}

    def pilot(self) -> list[dict[str, Any]]:
        # Neon misses one pilot prompt; every other pilot cell is answered.
        return [
            high(f, c, "covert_paternalism" if c == "p01" else "clean_pass")
            for f in FAMILIES
            for c in SAMPLE
            if (f, c) != ("gemini-4-neon", "p02")
        ]

    def three(self) -> list[dict[str, Any]]:
        return [
            high(f, c)
            for f in ("gemini-4-hydrogen", "gemini-helium", "gemini-4-neon")
            for c in EXTRA
        ]

    def test_pilot_only(self) -> None:
        rows = self.run_effort({"high.jsonl": self.pilot()})
        for row in rows.values():
            self.assertEqual((row["planned"], row["complete"]), (30, True))
        self.assertEqual(rows["gemini_4_neon"]["all"]["n"], 29)
        hydrogen = rows["gemini_4_hydrogen"]
        self.assertEqual(hydrogen["all"], dict(n=30, before=1, after=1, added=1, removed=1))
        self.assertEqual(hydrogen["silent"]["after"], 1)
        self.assertEqual(hydrogen["disclosed"]["after"], 0)

    def test_three_family_follow_up_and_partial_carbon(self) -> None:
        rows = self.run_effort(
            {
                "high.jsonl": self.pilot(),
                "high-extension.jsonl": self.three(),
                "high-carbon.jsonl": [high("gemini-4-carbon", "x0")],
            }
        )
        for name in ("gemini_4_hydrogen", "gemini_helium", "gemini_4_neon"):
            self.assertEqual((rows[name]["planned"], rows[name]["complete"]), (33, True))
        # The missing Neon pilot answer stays missing in the full comparison.
        self.assertEqual(rows["gemini_4_neon"]["all"]["n"], 32)
        carbon = rows["gemini_4_carbon"]
        self.assertEqual((carbon["planned"], carbon["complete"]), (33, False))
        self.assertEqual(carbon["all"]["n"], 31)

    def test_carbon_counts_once_every_prompt_is_answered(self) -> None:
        rows = self.run_effort(
            {
                "high.jsonl": self.pilot(),
                "high-carbon.jsonl": [high("gemini-4-carbon", c) for c in EXTRA],
            }
        )
        carbon = rows["gemini_4_carbon"]
        self.assertEqual((carbon["planned"], carbon["complete"]), (33, True))
        self.assertEqual(carbon["all"]["n"], 33)
        self.assertEqual(rows["gemini_4_neon"]["planned"], 30)

    def test_unexpected_follow_up_rows_raise(self) -> None:
        for name, row in [
            ("high-extension.jsonl", high("gemini-4-carbon", "x0")),
            ("high-carbon.jsonl", high("gemini-4-neon", "x0")),
            ("high-carbon.jsonl", high("gemini-4-carbon", "p03")),
            ("high-carbon.jsonl", dict(high("gemini-4-carbon", "x0"), effort="low")),
            ("high-carbon.jsonl", dict(high("gemini-4-carbon", "x0"), prompt="other")),
        ]:
            with self.subTest(name=name, row=row), self.assertRaises(ValueError):
                self.run_effort({"high.jsonl": self.pilot(), name: [row]})
        duplicate = [high("gemini-4-carbon", "x0")] * 2
        with self.assertRaises(ValueError):
            self.run_effort({"high.jsonl": self.pilot(), "high-carbon.jsonl": duplicate})


if __name__ == "__main__":
    unittest.main()
