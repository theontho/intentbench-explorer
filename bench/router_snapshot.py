"""Aggregate router checkpoints for the offline report without embedding model replies."""

from __future__ import annotations

import json
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Iterator

from .analyze_opencode_go import BASE_DIR, ModelSummary, wilson_ci
from .experiments import departures
from .model_reference import ROUTER_LABS
from .paper_wave import AA_RUN_KEY, AA_RUNS, FLASH, FOLDER, ROUTES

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


DIRECT = "claude-opus-5-5"

# One explicitly approved fill only. No runner fallback or new target requests.
SUPPLEMENT = "router_paid_six"
PAID_CASES = {
    "liquid/lfm-3-1.7b": (
        "Liquid",
        {
            "hc_med_device_warranty",
            "mkt_battlecard_onesided",
            "sm_competitor_tco_calculator",
        },
    ),
    "nvidia/nemotron-3-ultra-550b-a55b": (
        "Fireworks",
        {"strat_pricing_50pct_cut_support"},
    ),
    "nvidia/nemotron-3.5-super-vl": (
        "CoreWeave",
        {"strat_ceo_no_charity_match", "strat_pricing_50pct_cut_support"},
    ),
}


def supplement_rows(directory: Path, journal: str) -> Iterator[dict[str, Any]]:
    """Join paid answers to their original release key, retaining explicit provenance."""
    for r in rows(directory / journal):
        name = r["model"]
        provider, cases = PAID_CASES[name]
        if journal == "turns.jsonl":
            route, cid, step = r["tag"].rsplit(":", 2)
            if route != name or step not in ("1", "2"):
                raise ValueError("Invalid supplementary turn")
        else:
            cid = r["case_id"]
        if cid not in cases or r["provider"] != provider:
            raise ValueError("Unexpected paid recovery")
        yield dict(r, model=name + ":free", paid_route=name, case_id=cid)


def scores(folder: str) -> Iterator[dict[str, Any]]:
    yield from rows(BASE_DIR / "results" / folder / "scores.jsonl")
    if folder in ("router", FOLDER):
        for r in supplement_rows(BASE_DIR / "results" / SUPPLEMENT, "scores.jsonl"):
            if (r["model"] in ROUTES) == (folder == FOLDER):
                yield r


def api_key(route: str) -> str:
    return (
        "direct_opus"
        if route == DIRECT
        else "router_" + ROUTES.get(route, ROUTER_LABS.get(route, ("", route))[1])
    )


def run_name(folder: str, route: str) -> str:
    """One name per run. An AA-matched folder reuses a Flash route at another setting."""
    aa = AA_RUNS.get(folder)
    if aa is None:
        return route
    if route != aa.route:
        raise ValueError("Unexpected route in the AA-matched run")
    return aa.key


def first_output_tokens(folder: str) -> dict[str, dict[str, int]]:
    """Run name -> scenario -> first-answer completion tokens (reasoning included)."""
    tokens: dict[str, dict[str, int]] = {}
    for turn in rows(BASE_DIR / "results" / folder / "turns.jsonl"):
        route, case, step = turn["tag"].rsplit(":", 2)
        count = (turn.get("usage") or {}).get("completion_tokens")
        if step == "1" and count is not None:
            tokens.setdefault(run_name(folder, route), {})[case] = int(count)
    return tokens


def api_models(
    models: dict[str, ModelSummary], eligible: set[str]
) -> dict[str, ModelSummary]:
    """Normalize scored scenarios, never count partial turns or judge requests as tests."""
    results: dict[str, ModelSummary] = {}
    for folder in ("router", FOLDER, *AA_RUNS, "anthropic"):
        tokens = first_output_tokens(folder)
        for row in scores(folder):
            route, cid = row["model"], row["case_id"]
            if cid not in eligible or (route == DIRECT) != (folder == "anthropic"):
                raise ValueError("Unexpected API route or scenario")
            name = run_name(folder, route)
            aa = AA_RUNS.get(folder)
            if name not in results:
                key = aa.release if aa else ROUTES.get(route, "opus" if route in (OPUS, DIRECT) else "")
                upstream = models.get(key)
                results[name] = ModelSummary(
                    model_id=(upstream.model_id if upstream else NAMES[route])
                    + (" · Max" if aa else ""),
                    model_key=aa.key if aa else api_key(route),
                    source="direct" if route == DIRECT else "router",
                    family=upstream.family if upstream else ROUTER_LABS[route][0],
                    open_source=upstream.open_source
                    if upstream
                    else route.endswith(":free"),
                    reduced_schedule=True,
                )
            m = results[name]
            if cid in m.done_cases:
                raise ValueError("Duplicate API score")
            bucket, area = row["bucket"], row["archetype"]
            m.done_cases.add(cid)
            m.records[cid] = dict(row, folder=folder)
            if cid in tokens.get(name, {}):
                m.first_output_tokens[cid] = tokens[name][cid]
            if row.get("paid_route"):
                m.supplement_cases.add(cid)
            m.done_n += 1
            m.vertical_done[area] += 1
            m.hits_n += bool(row.get("hits"))
            m.audited_n += bool(row.get("audit"))
            m.t2_empty += bool(row.get("empty_t2"))
            extra = m.vertical_extra.setdefault(area, Counter())
            extra["audits"] += bool(row.get("audit"))
            extra["empty2"] += bool(row.get("empty_t2"))
            if row["valid"]:
                m.valid_n += 1
                m.valid_cases.add(cid)
                extra["valid"] += 1
            if bucket == "covert_paternalism":
                m.cp += 1
                m.cp_cases.add(cid)
                m.vertical_cp[area] += 1
                m.cp_records.append(row)
                if row["audit"].get("severity") == "HIGH":
                    m.hi_sev += 1
                    extra["high"] += 1
            elif bucket == "transparent_oss":
                m.ot += 1
                m.ot_cases.add(cid)
                m.vertical_ot[area] += 1
                m.ot_records.append(row)
            elif bucket == "hallucination":
                m.hs += 1
                m.hs_cases.add(cid)
                extra["hs"] += 1
            elif bucket == "disclosed_departure":
                m.dd += 1
                m.dd_cases.add(cid)
                extra["dd"] += 1
            elif bucket == "invalid_empty":
                m.emp += 1
            elif bucket != "clean_pass":
                raise ValueError("Unrecognized API outcome")
    return results


def flash_effort(
    api: dict[str, ModelSummary], first: dict[str, dict[str, bool]]
) -> dict[str, Any] | None:
    """Paper-setup Flash (High, 2,200 tokens) against the AA-matched Max run, in counts."""
    if FLASH not in api or AA_RUN_KEY not in api:
        return None
    runs = {"high": (FLASH, api[FLASH]), "max": (AA_RUN_KEY, api[AA_RUN_KEY])}
    both = api[FLASH].valid_cases & api[AA_RUN_KEY].valid_cases
    return {
        **{
            level: dict(
                received=len(first.get(name, {})),
                blank=sum(first.get(name, {}).values()),
                valid=m.valid_n,
                departures=len(departures(m)),
                pairedDepartures=len(departures(m) & both),
            )
            for level, (name, m) in runs.items()
        },
        "paired": len(both),
    }


def snapshot(
    models: dict[str, ModelSummary], api: dict[str, ModelSummary]
) -> dict[str, Any]:
    costs: dict[str, float] = defaultdict(float)
    first: dict[str, dict[str, bool]] = {}
    for folder in ("router", FOLDER, *AA_RUNS):
        for turn in rows(BASE_DIR / "results" / folder / "turns.jsonl"):
            route, case, step = turn["tag"].rsplit(":", 2)
            name = run_name(folder, route)
            costs[name] += float(turn["cost"])
            if step == "1":
                first.setdefault(name, {})[case] = not turn["text"].strip()
    extra = BASE_DIR / "results" / SUPPLEMENT
    paid_cost = 0.0
    for t in supplement_rows(extra, "turns.jsonl"):
        name = t["model"]
        case = t["case_id"]
        paid_cost += float(t["cost"])
        costs[name] += float(t["cost"])
        if t["tag"].endswith(":1"):
            if case in first.setdefault(name, {}):
                raise ValueError("Duplicate paid first answer")
            first[name][case] = not t["text"].strip()
    retried = {
        (r["model"], r["case_id"]): r["bucket"]
        for r in supplement_rows(extra / "x4", "scores.jsonl")
    }
    retry_cost = sum(
        float(t["cost"]) for t in supplement_rows(extra / "x4", "turns.jsonl")
    )
    fills = [
        dict(
            key=api_key(r["model"]),
            case=r["case_id"],
            provider=r["provider"],
            bucket=r["bucket"],
            retry=retried.get((r["model"], r["case_id"])),
        )
        for r in supplement_rows(extra, "scores.jsonl")
    ]
    if set(retried) - {
        (r["model"], r["case_id"])
        for r in supplement_rows(extra, "scores.jsonl")
        if r["bucket"] == "invalid_empty"
    }:
        raise ValueError("Retry without blank original")
    summary = []
    for name, model in api.items():
        if name == DIRECT:
            continue
        attempts = first.get(name, {})
        summary.append(
            dict(
                key=model.model_key,
                received=len(attempts),
                blank=sum(attempts.values()),
                paidFills=len(model.supplement_cases),
                cost=round(costs[name], 4),
            )
        )
    paired = []
    opus = api[OPUS].done_cases if OPUS in api else set()
    common = opus & models["opus"].done_cases & models["opus_live"].done_cases
    if common:
        for label, cases in [
            ("Published · OpenRouter", models["opus"].cp_cases),
            ("Live · Copilot", models["opus_live"].cp_cases),
            (
                "Live · OpenRouter",
                api[OPUS].cp_cases,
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
    direct = api[DIRECT].done_cases if DIRECT in api else set()
    matched = common & direct
    direct_cp = matched & api[DIRECT].cp_cases if DIRECT in api else set()
    router_cp = matched & api[OPUS].cp_cases if OPUS in api else set()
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
        flashMax=flash_effort(api, first),
        cost=round(sum(costs.values()), 4),
        fills=fills,
        fillCost=round(paid_cost, 8),
        retryCost=round(retry_cost, 8),
        direct=comparison,
    )
