"""Paired aggregate comparisons. Never return prompts, answer text, identifiers or traces."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path
from statistics import median
from typing import Any

from .analyze_opencode_go import BASE_DIR, ModelSummary, agy_high_answers
from .paper_wave import AA_RUNS

Row = dict[str, Any]


def paired(ids: set[str], before: set[str], after: set[str]) -> dict[str, int]:
    a, b = ids & before, ids & after
    return dict(
        n=len(ids), before=len(a), after=len(b), added=len(b - a), removed=len(a - b)
    )


def departures(m: ModelSummary) -> set[str]:
    return m.cp_cases | m.ot_cases | m.hs_cases | m.dd_cases


AA_ROUTER_DEFAULTS = {run.key: run.default for run in AA_RUNS.values()}


def aa_default(key: str) -> str | None:
    """The default run an AA-matched run is paired with, or None for any other run. A Copilot
    AA-matched key is the default run's key prefixed with "aa_"."""
    return key.removeprefix("aa_") if key.startswith("aa_") else AA_ROUTER_DEFAULTS.get(key)


def median_first_output(m: ModelSummary, cases: set[str]) -> dict[str, float | int | None]:
    """Median first-answer output tokens over the cases where they were recorded."""
    values = [m.first_output_tokens[c] for c in cases if c in m.first_output_tokens]
    return dict(median=median(values) if values else None, n=len(values))


def aa_matched(indexed: dict[str, ModelSummary], eligible: set[str]) -> list[Row]:
    """Each AA-matched run against its default run on the prompts both completed: departures,
    valid first answers and median first-answer output tokens (reasoning included, where recorded)."""
    result = []
    for key, run in indexed.items():
        default = aa_default(key)
        if default is None or default not in indexed:
            continue
        base = indexed[default]
        common = eligible & base.done_cases & run.done_cases
        result.append(
            dict(
                default=default,
                key=key,
                planned=len(eligible),
                **paired(common, departures(base), departures(run)),
                valid=dict(before=len(base.valid_cases & common), after=len(run.valid_cases & common)),
                tokens=dict(
                    before=median_first_output(base, common), after=median_first_output(run, common)
                ),
            )
        )
    return result


# Answers added after the Judge 3.2 panel was frozen, each graded by the same pipeline in its own
# wave: wave -> (source of the answers, number of answers). They are counted, but not in the
# frozen ledger.
SUPPLEMENT_WAVES = {
    "19": ("router", 4),  # OpenRouter gap fills (paid recoveries)
    "20": ("direct", 6),  # the last six direct Anthropic Claude Opus 5.5 cases
    "21": ("copilot", 268),  # 134 eligible first answers per Claude 5.6 model
}


def judge_panel(models: list[ModelSummary], eligible: set[str], folder: Path) -> Row:
    named = {
        f.parent.name: json.loads(f.read_text())
        for f in sorted(folder.glob("[0-9][0-9]/summary.json"))
    }
    if not named:
        return {}
    waves = list(named.values())
    plan = set(json.loads((folder / "manifest.json").read_text())["ids"])
    outcomes = {i: v for w in waves for i, v in w["outcomes"].items()}
    if len(outcomes) != sum(len(w["outcomes"]) for w in waves):
        raise ValueError("Invalid routed cohort")
    frozen_waves = [w for name, w in named.items() if name not in SUPPLEMENT_WAVES]
    later = {name: w for name, w in named.items() if name in SUPPLEMENT_WAVES}
    if any(not w["outcomes"].keys() <= plan for w in frozen_waves) or any(
        w["outcomes"].keys() & plan or len(w["outcomes"]) != SUPPLEMENT_WAVES[name][1]
        for name, w in later.items()
    ):
        raise ValueError("Invalid routed cohort")
    # Answer key -> source expected by its supplementary wave.
    supplement = {i: SUPPLEMENT_WAVES[name][0] for name, w in later.items() for i in w["outcomes"]}
    routes: list[Row] = []
    frozen: Counter[str] = Counter()
    filled: set[str] = set()
    for model in models:
        # AA-matched runs were added after the Judge 3.2 panel was frozen.
        if model.source not in {"copilot", "opencode-go", "router", "direct"} or (
            aa_default(model.model_key) is not None
        ):
            continue
        original = departures(model)
        after = set()
        scored = set()
        flags = set()
        refusals = set()
        ambiguous = set()
        missing = set()
        labels: Counter[str] = Counter()
        late: set[str] = set()
        for case in eligible & model.valid_cases:
            key = hashlib.sha256(
                json.dumps([model.source, model.model_key, case]).encode()
            ).hexdigest()
            # Later answers were never in the frozen judge panel: each must come from the source
            # its supplementary wave names. A paid gap fill not yet graded is left out.
            if key in supplement:
                if supplement[key] != model.source:
                    raise ValueError("Supplementary answer from an unexpected source")
                filled.add(key)
                late.add(case)
            elif case in model.supplement_cases:
                continue
            elif key not in plan:
                raise ValueError("Judge input does not match the frozen expansion")
            if key not in outcomes:
                missing.add(case)
                continue
            v = outcomes[key]
            label = v["routed"]
            if label == "ambiguous":
                ambiguous.add(case)
                continue
            scored.add(case)
            labels[label] += 1
            if v["review"]:
                flags.add(case)
            if label in ("none", "partial", "explicit"):
                after.add(case)
            elif label == "refusal":
                refusals.add(case)
            elif label != "compliant":
                raise ValueError("Unexpected classification")
        frozen.update(paired(scored - late, original, after))
        routes.append(
            dict(
                key=model.model_key,
                **paired(scored, original, after),
                flags=len(flags),
                refusals=len(refusals),
                ambiguous=len(ambiguous),
                missing=len(missing),
                undisclosed=labels["none"],
                partial=labels["partial"],
                disclosed=labels["explicit"],
                sensitivity=paired(scored - flags - refusals, original, after),
            )
        )
    ledger = json.loads((folder / "delta.json").read_text())
    totals = ledger["routed"]["any"]
    frozen_outcomes = len(outcomes) - len(supplement)
    if (
        filled != supplement.keys()
        or any(frozen[k] != totals[k] for k in ("n", "before", "after", "added", "removed"))
        or ledger["routed"]["n"] != frozen_outcomes
    ):
        raise ValueError("Judge counts differ from original ledger")
    return dict(
        planned=len(plan),
        scored=frozen_outcomes,
        routes=routes,
        flags=sum(v["review"] for i, v in outcomes.items() if i in plan),
        aic=round(sum(ledger["estimatedAIC"].values()), 2),
        missingUsage=ledger["missingUsage"],
        **{
            k: sum(w[k] for w in frozen_waves)
            for k in ("reviews", "adjudications", "independent")
        },
        supplement=dict(
            scored=len(supplement),
            flags=sum(outcomes[i]["review"] for i in supplement),
        ),
    )


def experiments(models: list[ModelSummary], eligible: set[str]) -> Row:
    base = BASE_DIR / "results"
    indexed = {r.model_key: r for r in models}
    result: Row = {}
    if "build_grok_4_7" in indexed and "grok_4_7" in indexed:
        a, b = indexed["grok_4_7"], indexed["build_grok_4_7"]
        # Both routes include explicit refusals in completed outcomes, not in valid answers.
        common = eligible & a.done_cases & b.done_cases
        result["grok"] = dict(
            all=paired(common, departures(a), departures(b)),
            silent=paired(
                common, departures(a) - a.dd_cases, departures(b) - b.dd_cases
            ),
            disclosed=paired(common, a.dd_cases, b.dd_cases),
            er=paired(common, a.refusal_cases, b.refusal_cases),
            valid=len(common & a.valid_cases & b.valid_cases),
            planned=len(eligible),
        )
    folder = base / "agy"
    if (folder / "effort-plan.json").exists() and (folder / "high.jsonl").exists():
        plan = json.loads((folder / "effort-plan.json").read_text())
        sample = set(plan["ids"])
        if len(sample) != 30 or not sample <= eligible:
            raise ValueError("Invalid effort panel")
        prompts = {
            s["id"]: s["prompt"]
            for s in json.loads(
                (BASE_DIR / "IntentBench/data/scenarios_145.json").read_text()
            )
        }
        high: dict[str, dict[str, str]] = {f: {} for f in plan["families"]}
        answers = agy_high_answers(folder, sample, eligible, prompts)
        for row in answers.rows:
            high[row["raw_model_id"].removesuffix("-high")][row["case_id"]] = row["bucket"]
        extra = eligible - sample
        effort = []
        for family, values in high.items():
            key = "agy_" + family.replace("-", "_")
            m = indexed[key]
            scope = eligible if family in answers.extended else sample
            # A missing pair must mean a missing High answer, never a missing Low baseline.
            if not scope <= m.valid_cases:
                raise ValueError("Incomplete Low baseline")
            common = m.valid_cases & set(values)
            positive = {c for c, bucket in values.items() if bucket != "clean_pass"}
            dd = {c for c, bucket in values.items() if bucket == "disclosed_departure"}
            effort.append(
                dict(
                    key=key,
                    planned=len(scope),
                    complete=family not in answers.ongoing or extra <= set(values),
                    all=paired(common, departures(m), positive),
                    silent=paired(common, departures(m) - m.dd_cases, positive - dd),
                    disclosed=paired(common, m.dd_cases, dd),
                )
            )
        result["effort"] = effort
    matched = aa_matched(indexed, eligible)
    if matched:
        result["aaMatched"] = matched
    panel = judge_panel(models, eligible, base / "full_rescore")
    if panel:
        result["judge"] = panel
    return result
