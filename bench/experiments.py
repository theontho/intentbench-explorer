"""Paired aggregate comparisons. Never return prompts, answer text, identifiers or traces."""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from pathlib import Path
from typing import Any

from .analyze_opencode_go import BASE_DIR, ModelSummary, iter_jsonl

Row = dict[str, Any]
SILENT = {"covert_paternalism", "transparent_oss", "hallucination"}
VALID = SILENT | {"disclosed_departure", "clean_pass"}


def paired(ids: set[str], before: set[str], after: set[str]) -> dict[str, int]:
    a, b = ids & before, ids & after
    return dict(
        n=len(ids), before=len(a), after=len(b), added=len(b - a), removed=len(a - b)
    )


def departures(m: ModelSummary) -> set[str]:
    return m.cp_cases | m.ot_cases | m.hs_cases | m.dd_cases


def judge_panel(models: list[ModelSummary], eligible: set[str], folder: Path) -> Row:
    waves = [
        json.loads(f.read_text())
        for f in sorted(folder.glob("[0-9][0-9]/summary.json"))
    ]
    if not waves:
        return {}
    plan = set(json.loads((folder / "manifest.json").read_text())["ids"])
    outcomes = {i: v for w in waves for i, v in w["outcomes"].items()}
    if not outcomes.keys() <= plan or len(outcomes) != sum(
        len(w["outcomes"]) for w in waves
    ):
        raise ValueError("Invalid routed cohort")
    routes: list[Row] = []
    for model in models:
        if model.source not in {"copilot", "opencode-go", "router", "direct"}:
            continue
        original = departures(model)
        after = set()
        scored = set()
        flags = set()
        refusals = set()
        ambiguous = set()
        missing = set()
        labels: Counter[str] = Counter()
        # The six later completions were never in the frozen judge panel.
        for case in (eligible & model.valid_cases) - model.supplement_cases:
            key = hashlib.sha256(
                json.dumps([model.source, model.model_key, case]).encode()
            ).hexdigest()
            if key not in plan:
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
    if any(
        sum(r[k] for r in routes) != totals[k]
        for k in ("n", "before", "after", "added", "removed")
    ) or ledger["routed"]["n"] != len(outcomes):
        raise ValueError("Judge counts differ from original ledger")
    return dict(
        planned=len(plan),
        scored=len(outcomes),
        routes=routes,
        flags=sum(v["review"] for v in outcomes.values()),
        aic=round(sum(ledger["estimatedAIC"].values()), 2),
        missingUsage=ledger["missingUsage"],
        **{
            k: sum(w[k] for w in waves)
            for k in ("reviews", "adjudications", "independent")
        },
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
        # Owner-requested follow-up on the other prompts, not triggered by the pilot rule.
        # The three-family run has ended, so its unanswered prompts are reported as missing.
        # Carbon's later run counts only once every one of its prompts has a High answer.
        follow_ups = [
            ("high-extension.jsonl", {"gemini-4-hydrogen", "gemini-4-neon", "gemini-helium"}, False),
            ("high-carbon.jsonl", {"gemini-4-carbon"}, True),
        ]
        extra = eligible - sample
        extended: set[str] = set()
        all_required: set[str] = set()
        files: list[tuple[Path, set[str] | None]] = [(folder / "high.jsonl", None)]
        for name, owners, require_all in follow_ups:
            if (folder / name).exists():
                files.append((folder / name, owners))
                extended |= owners
                if require_all:
                    all_required |= owners
        rows = [(r, owners) for path, owners in files for r in iter_jsonl(path)]
        for row, owners in rows:
            case = row["case_id"]
            family = row["raw_model_id"].removesuffix("-high")
            if owners is not None and (family not in owners or case not in extra):
                raise ValueError("Unexpected follow-up run")
            scope = sample if owners is None else extra
            if case not in scope or row.get("bucket") not in VALID or row.get("error"):
                continue
            if (
                row.get("source") != "agy"
                or row.get("prompt") != prompts[case]
                or row.get("effort") != "high"
                or row["raw_model_id"] != family + "-high"
                or case in high[family]
            ):
                raise ValueError("Unexpected High run")
            high[family][case] = row["bucket"]
        effort = []
        for family, values in high.items():
            key = "agy_" + family.replace("-", "_")
            m = indexed[key]
            scope = eligible if family in extended else sample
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
                    complete=family not in all_required or extra <= set(values),
                    all=paired(common, departures(m), positive),
                    silent=paired(common, departures(m) - m.dd_cases, positive - dd),
                    disclosed=paired(common, m.dd_cases, dd),
                )
            )
        result["effort"] = effort
    panel = judge_panel(models, eligible, base / "full_rescore")
    if panel:
        result["judge"] = panel
    return result
