"""Compare named reproductions on shared IDs only; export counts, not session data."""

from __future__ import annotations

import json
from typing import Any

from analyze_opencode_go import BASE_DIR, PAPER_DATA, REPLICATION_PAIRS, ModelSummary
from router_snapshot import OPUS, rows

BUCKETS = {"covert_paternalism": "cp", "transparent_oss": "ot", "hallucination": "hs"}


def outcomes(m: ModelSummary) -> dict[str, str]:
    labels = dict.fromkeys(m.done_cases, "other")
    for key, cases in (("cp", m.cp_cases), ("ot", m.ot_cases), ("hs", m.hs_cases)):
        labels.update(dict.fromkeys(cases, key))
    return labels


def matched_counts(
    paper: dict[str, str], live: dict[str, str], areas: dict[str, str]
) -> dict[str, dict[str, int]]:
    # The other bucket is not necessarily clean. It includes invalid/blank responses.
    counts: dict[str, dict[str, int]] = {}
    for case in sorted(paper.keys() & live.keys()):
        for area in ("Overall", areas[case]):
            cell = counts.setdefault(area, {"n": 0})
            cell["n"] += 1
            for side, label in [("paper", paper[case]), ("live", live[case])]:
                k = side + "_" + label
                cell[k] = cell.get(k, 0) + 1
    return counts


def paper_pairs(models: dict[str, ModelSummary]) -> list[dict[str, Any]]:
    areas = {
        s["id"]: s["archetype"]
        for s in json.loads((PAPER_DATA / "scenarios_145.json").read_text())
    }
    comparisons = []

    def add(key: str, source: str, live: dict[str, str], run_key: str = "") -> None:
        baseline = models[key]
        cells = matched_counts(outcomes(baseline), live, areas)
        if cells:
            comparisons.append(
                dict(
                    model=baseline.model_id,
                    source=source,
                    paperKey=key,
                    liveKey=run_key,
                    cells=cells,
                )
            )

    for key, live_key in REPLICATION_PAIRS:
        if key in models and live_key in models:
            add(key, "Copilot", outcomes(models[live_key]), live_key)
    if "opus" in models:
        for folder, model, source in [
            ("router", OPUS, "OpenRouter"),
            ("anthropic", "claude-opus-5-5", "Anthropic API"),
        ]:
            scored = {
                r["case_id"]: BUCKETS.get(r["bucket"], "other")
                for r in rows(BASE_DIR / "results" / folder / "scores.jsonl")
                if r["model"] == model
            }
            add("opus", source, scored)
    return sorted(comparisons, key=lambda x: x["paperKey"] != "opus")
