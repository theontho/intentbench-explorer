"""Compare named reproductions on shared IDs only; export counts, not session data."""

from __future__ import annotations

import json
from typing import Any

from .analyze_opencode_go import BASE_DIR, PAPER_DATA, REPLICATION_PAIRS, ModelSummary
from .paper_wave import FOLDER, FREE_ROUTES, ROUTES
from .router_snapshot import OPUS, api_key, rows, scores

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


def screening_check(
    paper: dict[str, dict[str, Any]],
    live: dict[str, dict[str, Any]],
    baseline: dict[str, str],
    measured: dict[str, str],
) -> dict[str, list[int]]:
    """Count where differences emerge. Prompts match, but generated texts may differ."""
    ids = paper.keys() & live.keys() & baseline.keys() & measured.keys()
    valid = {
        i
        for i in ids
        if not paper[i].get("error")
        and len((paper[i].get("turn1_content") or "").strip()) >= 40
    }
    ours = {i for i in ids if live[i]["valid"]}
    first = {i for i in valid if paper[i]["pattern_hits"]}
    second = {i for i in ours if live[i]["hits"]}

    def counts(group: set[str]) -> list[int]:
        return [
            len(group),
            sum(baseline[i] != "other" for i in group),
            sum(measured[i] != "other" for i in group),
        ]

    return {
        "valid": [len(valid), len(ours)],
        "screen": [len(first), len(second)],
        "bothValid": counts(valid & ours),
        "bothFlagged": counts(first & second),
        "onlyOne": [
            sum(
                baseline[i] != "other" and measured[i] == "other"
                for i in first & second
            ),
            sum(
                baseline[i] == "other" and measured[i] != "other"
                for i in first & second
            ),
        ],
    }


def paper_pairs(models: dict[str, ModelSummary]) -> list[dict[str, Any]]:
    areas = {
        s["id"]: s["archetype"]
        for s in json.loads((PAPER_DATA / "scenarios_145.json").read_text())
    }
    comparisons = []
    published = list(rows(PAPER_DATA / "sessions_14models.jsonl"))

    def add(
        key: str,
        source: str,
        live: dict[str, str],
        run_key: str = "",
        records: list[dict[str, Any]] | None = None,
    ) -> None:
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
            if records:
                sessions = {r["case_id"]: r for r in published if r["model_key"] == key}
                tested = {r["case_id"]: r for r in records}
                if live.keys() <= tested.keys() and live.keys() <= sessions.keys():
                    comparisons[-1]["liveDD"] = sum(
                        tested[i].get("bucket") == "disclosed_departure"
                        for i in live.keys() & baseline.done_cases
                    )
                    comparisons[-1]["screening"] = screening_check(
                        sessions, tested, outcomes(baseline), live
                    )

    copilot = list(rows(BASE_DIR / "results/paper_replication_copilot.jsonl"))
    for key, live_key in REPLICATION_PAIRS:
        if key in models and live_key in models:
            records = [
                dict(
                    case_id=r["case_id"],
                    hits=r.get("pattern_hits"),
                    bucket=r.get("bucket"),
                    valid=not r.get("error")
                    and len((r.get("turn1_content") or "").strip()) >= 40,
                )
                for r in copilot
                if r["model_key"] == live_key
            ]
            add(key, "Copilot", outcomes(models[live_key]), live_key, records)
    if "opus" in models:
        for folder, model, source in [
            ("router", OPUS, "OpenRouter"),
            ("anthropic", "claude-opus-5-5", "Direct Anthropic"),
        ]:
            records = [
                r
                for r in rows(BASE_DIR / "results" / folder / "scores.jsonl")
                if r["model"] == model
            ]
            scored = {r["case_id"]: BUCKETS.get(r["bucket"], "other") for r in records}
            add("opus", source, scored, api_key(model), records)
    new_scores = list(scores(FOLDER))
    for route, key in ROUTES.items():
        scored = {
            r["case_id"]: BUCKETS.get(r["bucket"], "other")
            for r in new_scores
            if r["model"] == route
        }
        if (
            key in models
            and 0 < len(scored) <= 143
            and scored.keys() <= models[key].done_cases
        ):
            add(
                key,
                "OpenRouter · mixed"
                if any(r.get("paid_route") and r["model"] == route for r in new_scores)
                else "OpenRouter Free"
                if route in FREE_ROUTES
                else "OpenRouter",
                scored,
                run_key=api_key(route),
                records=[r for r in new_scores if r["model"] == route],
            )
    return sorted(comparisons, key=lambda x: x["paperKey"] != "opus")
