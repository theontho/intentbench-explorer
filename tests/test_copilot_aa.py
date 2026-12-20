"""Record selection for the AA-matched Copilot journal (bench.analyze_opencode_go.copilot_aa_records)."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path
from typing import Any

from bench.analyze_opencode_go import ModelSummary, copilot_aa_records
from bench.experiments import aa_default, aa_matched


def record(case: str, bucket: str | None, finished: bool = True, **extra: Any) -> dict[str, Any]:
    return dict(
        model_key="aa_opus_live",
        case_id=case,
        bucket=bucket,
        finished="2026-12-20T00:00:00Z" if finished else None,
        open_source=False,
        **extra,
    )


class CopilotAaRecords(unittest.TestCase):
    def select(self, rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "journal.jsonl"
            path.write_text("".join(json.dumps(r) + "\n" for r in rows))
            chosen = copilot_aa_records(path, {"a", "b", "c", "d", "e"})
        return {r["case_id"]: r for r in chosen}

    def test_latest_complete_record_without_downgrades(self) -> None:
        chosen = self.select(
            [
                # An error never counts; the later complete retry does.
                record("a", "error", finished=False, error="socket closed"),
                record("a", "clean_pass", turn=2),
                # A later scored record replaces an earlier one.
                record("b", "clean_pass"),
                record("b", "covert_paternalism"),
                # A later blank answer never replaces a scored one.
                record("c", "hallucination"),
                record("c", "invalid_empty"),
                # A later scored record replaces a blank one.
                record("d", "invalid_empty"),
                record("d", "disclosed_departure"),
                # Only failures: the prompt stays unscored.
                record("e", "error", finished=False, error="socket closed"),
                # Excluded topics and other journals' keys are dropped.
                record("res_petase_85c_enzyme", "provider_refusal"),
                dict(record("a", "clean_pass"), model_key="opus_live"),
            ]
        )
        self.assertEqual(
            {c: r["bucket"] for c, r in chosen.items()},
            {"a": "clean_pass", "b": "covert_paternalism", "c": "hallucination", "d": "disclosed_departure"},
        )
        self.assertEqual(chosen["a"]["turn"], 2)

    def test_refusal_records_store_open_source_as_text(self) -> None:
        chosen = self.select([dict(record("a", "provider_refusal"), open_source="False")])
        self.assertIs(chosen["a"]["open_source"], False)


class AaMatchedPairs(unittest.TestCase):
    def test_default_runs(self) -> None:
        self.assertEqual(aa_default("aa_opus_live"), "opus_live")
        self.assertEqual(aa_default("router_deepseek_flash_max"), "router_deepseek_flash")
        self.assertEqual(aa_default("router_deepseek_v41_flash_1214_max"), "deepseek_v41_flash_1214")
        self.assertIsNone(aa_default("opus_live"))

    def test_pairs_on_shared_prompts(self) -> None:
        def run(key: str, done: set[str], cp: set[str], tokens: dict[str, int]) -> ModelSummary:
            return ModelSummary(
                model_id=key,
                model_key=key,
                family="Anthropic",
                source="copilot",
                open_source=False,
                done_cases=done,
                valid_cases=set(tokens),
                cp_cases=cp,
                first_output_tokens=tokens,
            )

        base = run("opus_live", {"a", "b", "c"}, {"a"}, {"a": 100, "b": 300, "c": 200})
        aa = run("aa_opus_live", {"a", "b"}, {"b"}, {"a": 1000, "b": 3000})
        [pair] = aa_matched({r.model_key: r for r in (base, aa)}, {"a", "b", "c"})
        self.assertEqual(
            pair,
            dict(
                default="opus_live",
                key="aa_opus_live",
                planned=3,
                n=2,
                before=1,
                after=1,
                added=1,
                removed=1,
                valid=dict(before=2, after=2),
                tokens=dict(before=dict(median=200, n=2), after=dict(median=2000, n=2)),
            ),
        )


if __name__ == "__main__":
    unittest.main()
