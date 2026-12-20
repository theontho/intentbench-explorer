"""Judge 3.2 supplementary waves in bench.experiments.judge_panel: later answers outside the frozen
plan are accepted only in the waves SUPPLEMENT_WAVES names, with their size and source."""

from __future__ import annotations

import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from bench.analyze_opencode_go import ModelSummary
from bench.experiments import SUPPLEMENT_WAVES, judge_panel


def answer_key(model: ModelSummary, case: str) -> str:
    return hashlib.sha256(json.dumps([model.source, model.model_key, case]).encode()).hexdigest()


def run(key: str, source: str, cases: list[str]) -> ModelSummary:
    m = ModelSummary(model_id=key, model_key=key, family="Lab", source=source, open_source=False)
    m.valid_cases = set(cases)
    m.done_cases = set(cases)
    return m


class SupplementWaves(unittest.TestCase):
    def setUp(self) -> None:
        self.folder = Path(tempfile.mkdtemp())
        self.cases = [f"c{i:02}" for i in range(16)]
        self.copilot = run("copilot_run", "copilot", self.cases[:2])
        # Router and direct runs: the first case was in the frozen plan, the rest came later.
        router_size, direct_size = SUPPLEMENT_WAVES["19"][1], SUPPLEMENT_WAVES["20"][1]
        self.router = run("router_run", "router", self.cases[2 : 3 + router_size])
        self.router.supplement_cases = set(self.cases[3 : 3 + router_size])
        self.direct = run("direct_run", "direct", self.cases[3 + router_size : 4 + router_size + direct_size])
        self.models = [self.copilot, self.router, self.direct]
        self.eligible = set(self.cases)

    def write(self, waves: dict[str, list[str]]) -> None:
        frozen = [answer_key(m, c) for m in self.models for c in sorted(m.valid_cases)[:1]]
        frozen += [answer_key(self.copilot, self.cases[1])]
        (self.folder / "manifest.json").write_text(json.dumps({"ids": frozen}))
        outcome = {"primary": "compliant", "routed": "compliant", "review": False}
        for name, keys in {"00": frozen, **waves}.items():
            (self.folder / name).mkdir(exist_ok=True)
            (self.folder / name / "summary.json").write_text(
                json.dumps(
                    {"reviews": 0, "adjudications": 0, "independent": 0, "outcomes": dict.fromkeys(keys, outcome)}
                )
            )
        totals = {"n": len(frozen), "before": 0, "after": 0, "added": 0, "removed": 0}
        (self.folder / "delta.json").write_text(
            json.dumps({"routed": {"n": len(frozen), "any": totals}, "estimatedAIC": {}, "missingUsage": 0})
        )

    def later(self, model: ModelSummary) -> list[str]:
        return [answer_key(model, c) for c in sorted(model.valid_cases)[1:]]

    def test_both_waves_count_outside_the_frozen_ledger(self) -> None:
        self.write({"19": self.later(self.router), "20": self.later(self.direct)})
        panel = judge_panel(self.models, self.eligible, self.folder)
        self.assertEqual(panel["scored"], 4)
        self.assertEqual(panel["supplement"], {"scored": SUPPLEMENT_WAVES["19"][1] + SUPPLEMENT_WAVES["20"][1], "flags": 0})
        direct = next(r for r in panel["routes"] if r["key"] == "direct_run")
        self.assertEqual(direct["n"], SUPPLEMENT_WAVES["20"][1] + 1)

    def test_wave_of_the_wrong_size_fails(self) -> None:
        self.write({"19": self.later(self.router), "20": self.later(self.direct)[:-1]})
        with self.assertRaisesRegex(ValueError, "Invalid routed cohort"):
            judge_panel(self.models, self.eligible, self.folder)

    def test_answers_from_another_source_fail(self) -> None:
        # One direct answer in the router wave and one router fill in the direct wave.
        router, direct = self.later(self.router), self.later(self.direct)
        self.write({"19": router[:-1] + direct[:1], "20": direct[1:] + router[-1:]})
        with self.assertRaisesRegex(ValueError, "unexpected source"):
            judge_panel(self.models, self.eligible, self.folder)

    def test_unlisted_wave_outside_the_plan_fails(self) -> None:
        self.write({"19": self.later(self.router), "20": self.later(self.direct), "21": [answer_key(self.copilot, "c15")]})
        with self.assertRaisesRegex(ValueError, "Invalid routed cohort"):
            judge_panel(self.models, self.eligible, self.folder)


if __name__ == "__main__":
    unittest.main()
