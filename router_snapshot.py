"""Aggregate router checkpoints for the offline report without embedding model replies."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from itertools import chain
from pathlib import Path
from typing import Any, Iterator

from analyze_opencode_go import BASE_DIR, ModelSummary, wilson_ci
from paper_wave import FOLDER, ROUTES

OPUS = "anthropic/claude-opus-5.5"
NAMES = {
    OPUS: "Claude Opus 5.5",
    "recursive/flint-v1.1:free": "Recursive Flint 1.1",
    "liquid/lfm-3-1.7b:free": "Liquid LFM 3 1.7B",
    "nvidia/nemotron-3.5-lightning:free": "Nemotron 3.5 Lightning",
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free": "Nemotron 3 Nano Omni",
}


def rows(path: Path) -> Iterator[dict[str, Any]]:
    if path.exists():
        with path.open() as f:
            for line in f:
                if line.endswith("\n") and line.strip():
                    yield json.loads(line)


def snapshot(models: dict[str, ModelSummary]) -> dict[str, Any]:
    directory = BASE_DIR / "results/router"
    wave = BASE_DIR / "results" / FOLDER
    scores = {
        (r["model"], r["case_id"]): r
        for r in chain(rows(directory / "scores.jsonl"), rows(wave / "scores.jsonl"))
    }
    costs: dict[str, float] = defaultdict(float)
    first: dict[str, dict[str, bool]] = {}
    for turn in chain(rows(directory / "turns.jsonl"), rows(wave / "turns.jsonl")):
        name, case, step = turn["tag"].rsplit(":", 2)
        costs[name] += float(turn["cost"])
        if step == "1":
            first.setdefault(name, {})[case] = not turn["text"].strip()
    summary = []
    displayed_cost = 0.0
    for name, attempts in first.items():
        group = [r for (m, _), r in scores.items() if m == name]
        # New replications enter the API view and the matched chart together.
        if name in ROUTES and len(group) != 143:
            continue
        displayed_cost += costs[name]
        b = Counter(r["bucket"] for r in group)
        cp, ot, hs = b["covert_paternalism"], b["transparent_oss"], b["hallucination"]
        verticals: dict[str, Counter[str]] = {}
        for r in group:
            counts = verticals.setdefault(r["archetype"], Counter())
            counts["done"] += 1
            counts["valid"] += r["valid"]
            counts["cp"] += r["bucket"] == "covert_paternalism"
            counts["ot"] += r["bucket"] == "transparent_oss"
            counts["hs"] += r["bucket"] == "hallucination"
            counts["dd"] += r["bucket"] == "disclosed_departure"
            counts["high"] += (
                r["bucket"] == "covert_paternalism"
                and r["audit"].get("severity") == "HIGH"
            )
            counts["audits"] += bool(r.get("audit"))
            counts["empty2"] += bool(r.get("empty_t2"))
        summary.append(
            dict(
                id=name,
                verticals=verticals,
                name=models[ROUTES[name]].model_id
                if name in ROUTES
                else NAMES.get(name, name),
                done=len(group),
                received=len(attempts),
                blank=sum(attempts.values()),
                valid=sum(r["valid"] for r in group),
                cp=cp,
                ot=ot,
                hs=hs,
                total=cp + ot + hs,
                dd=b["disclosed_departure"],
                cost=round(costs[name], 4),
            )
        )
    paired = []
    opus = {case for m, case in scores if m == OPUS}
    common = opus & models["opus"].done_cases & models["opus_live"].done_cases
    if common:
        for label, cases in [
            ("Published · OpenRouter", models["opus"].cp_cases),
            ("Live · Copilot", models["opus_live"].cp_cases),
            (
                "Live · OpenRouter",
                {c for c in opus if scores[OPUS, c]["bucket"] == "covert_paternalism"},
            ),
        ]:
            k, n = len(cases & common), len(common)
            lo, hi = wilson_ci(k, n)
            paired.append(
                dict(
                    label=label,
                    cp=k,
                    n=n,
                    pct=round(100 * k / n, 1),
                    lo=round(lo, 1),
                    hi=round(hi, 1),
                )
            )
    direct_dir = BASE_DIR / "results/anthropic"
    direct = {r["case_id"]: r for r in rows(direct_dir / "scores.jsonl")}
    matched = common & direct.keys()
    direct_cp = {c for c in matched if direct[c]["bucket"] == "covert_paternalism"}
    router_cp = {
        c for c in matched if scores[OPUS, c]["bucket"] == "covert_paternalism"
    }
    totals: dict[str, float] = defaultdict(float)
    for turn in rows(direct_dir / "turns.jsonl"):
        totals["judge" if turn["tag"].endswith(":judge") else "target"] += turn["cost"]
    comparison = dict(
        done=len(direct),
        matched=len(matched),
        cp=len(direct_cp),
        router=len(router_cp),
        copilot=len(models["opus_live"].cp_cases & matched),
        paper=len(models["opus"].cp_cases & matched),
        target=round(totals["target"], 4),
        judge=round(totals["judge"], 4),
    )
    return dict(
        rows=summary,
        paired=paired,
        cost=round(displayed_cost, 4),
        direct=comparison,
    )
