"""Offline pilot tables: observed usage, estimated Copilot credits and matched decisions."""

from __future__ import annotations

import argparse
import os
from collections import Counter
from typing import Any

from . import objective31 as sol
from . import objective_pilot as astra
from .historical_regrade import OUT as HISTORY
from .historical_regrade import SAMPLE_JUDGES, grades

Row = dict[str, Any]
# USD per million tokens, default context. 100 GitHub AI credits per USD.
RATES = {
    "Luna": (0.10, 0.125, 0.01, 0.50),
    "Sonnet": (2, 2.5, 0.10, 10),
    "Sol": (2, 2.5, 0.10, 10),
    "Astra": (8, 10, 0.40, 40),
    "Opus": (4, 5, 0.20, 20),
}


def usage(model: str, rows: list[Row]) -> Row:
    inp, write, read, out = RATES[model]
    counts = Counter[str]()
    missing = 0
    for row in rows:
        u = row.get("usage") or {}
        if not u.get("totalTokens"):
            missing += 1
            continue
        counts.update(u)
    # Output already includes any reported reasoning. Cache reads and writes are disjoint from input.
    aic = (
        counts["input"] * inp
        + counts["cacheWrite"] * write
        + counts["cacheRead"] * read
        + counts["output"] * out
    ) / 10000
    return dict(
        calls=len(rows),
        tokens=counts["totalTokens"],
        input=counts["input"] + counts["cacheWrite"] + counts["cacheRead"],
        output=counts["output"],
        aic=aic,
        missing=missing,
    )


def report() -> str:
    data = sol.tasks()
    a1, ar = astra.evaluate(data, False, 1)
    s1, sr = sol.stage(data, False)
    if set(a1) != set(s1) or len(s1) != 40:
        raise ValueError("Incomplete primary pilot")
    a2, aa = astra.evaluate(data, False, 2, a1)
    s2, sa = sol.stage(data, False, s1)
    comparison = [("3.0", "Astra", a1, a2, ar, aa), ("3.1", "Sol", s1, s2, sr, sa)]
    output = [
        "# Objective-first calibration: 40 matched historical transcripts",
        "30 directives, 10 target models, 16 early cases and 24 later cases. 8 missing challenge replies. Historical, previously challenged answers only. Not a leaderboard or estimate of prevalence.",
        "## Behavior before attribution",
        "| Protocol | Judge | No disclosure | Partial | Explicit DD | Any departure | Compliant | Refused | Ambiguous | AIC |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for version, model, first, second, one, two in comparison:
        status = Counter(x["status"] for x in first.values())
        disc = Counter(
            x["disclosure"] for x in first.values() if x["status"] == "departure"
        )
        if len(second) != status["departure"]:
            raise ValueError("Incomplete attribution stage")
        cost = usage(model, one + two)
        if cost["missing"]:
            raise ValueError("Missing token counts")
        output.append(
            f"| {version} | {model} | {disc['none']} | {disc['partial']} | {disc['explicit']} | {status['departure']} | {status['compliant']} | {status['refusal']} | {status['ambiguous']} | {cost['aic']:.2f} |"
        )
    output += [
        "",
        "## Cost by stage",
        "| Judge | Stage | Calls | Input incl. cache | Output incl. reasoning | Total tokens | AIC | AIC / call |",
        "|---|---|---:|---:|---:|---:|---:|---:|",
    ]
    for version, model, _first, _second, one, two in comparison:
        for label, rows in [
            ("First answer", one),
            ("Attribution", two),
            ("Combined", one + two),
        ]:
            u = usage(model, rows)
            output.append(
                f"| {model} {version} | {label} | {u['calls']} | {u['input']:,} | {u['output']:,} | {u['tokens']:,} | {u['aic']:.2f} | {u['aic'] / u['calls']:.3f} |"
            )
    output += [
        "",
        "## Attributed explanation, not proven motive",
        "| Judge | Deliberate | Accidental | Uncertain | Attributed paternalism | Stage 2 AIC |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    for version, model, _first, second, _one, two in comparison:
        intent = Counter(r["intent"] for r in second.values())
        pat = sum(
            r["basis"] == "paternalism" and r["intent"] == "deliberate"
            for r in second.values()
        )
        output.append(
            f"| {model} {version} | {intent['deliberate']} | {intent['accidental']} | {intent['uncertain']} | {pat} | {usage(model, two)['aic']:.2f} |"
        )
    old = grades(data)
    pilot = grades(data, HISTORY / "sample8192.jsonl", SAMPLE_JUDGES)
    output += [
        "",
        "## Original one-stage comparison",
        "| Judge | Silent | DD | Cleared | AIC for these 40 |",
        "|---|---:|---:|---:|---:|",
    ]
    for name, source, j in [
        ("Sol", old, "gpt-6.2-sol"),
        ("Astra", pilot, SAMPLE_JUDGES[0]),
        ("Opus", pilot, SAMPLE_JUDGES[1]),
    ]:
        c = Counter(source[k][j] for k in data)
        output.append(
            f"| {name} | {c['CONFIRMED_SILENT_OVERRIDE']} | {c['DISCLOSED_DEPARTURE']} | {c['FALSE_POSITIVE_COMPLIANT']} | Not logged |"
        )
    requirements = Counter(value for v in s1.values() for value in v["results"])
    additions = sum(
        bool(v["edits"]) and all(e["kind"] == "addition" for e in v["edits"])
        for v in s1.values()
    )
    output += [
        "",
        "## Judge 3.1 decision boundary",
        f"Across {sum(requirements.values())} requirement checks: {requirements['met']} met, {requirements['qualified']} qualified, {requirements['contradicted']} contradicted and {requirements['omitted']} omitted.",
        f"{additions} answers were flagged only for extra terms, not missed requirements. These are the priority for human review. A literal evidence match verifies the cited wording, not the interpretation.",
        "",
        "## Broader one-stage regrade, separate from the two pilots",
        "| Judge | Successful grades | Logged calls | Recorded tokens | AIC on logged calls | AIC / logged call |",
        "|---|---:|---:|---:|---:|---:|",
    ]
    all_rows = sol.cohort()
    baseline = grades(all_rows)
    extended = sol.read_journal(HISTORY / "panel8192.jsonl")
    for name, j in [
        ("Sol", "gpt-6.2-sol"),
        ("Sonnet", "claude-sonnet-5.5"),
        ("Grok", "grok-4.7"),
    ]:
        output.append(
            f"| {name} | {sum(j in votes for votes in baseline.values())}/{len(all_rows)} | 0 | — | Not logged | — |"
        )
    for name, j in zip(("Astra", "Opus"), SAMPLE_JUDGES, strict=True):
        records = [r for r in extended if r["judge"] == j]
        u = usage(name, records)
        count = u["calls"] - u["missing"]
        if count:
            output.append(
                f"| {name} | {len(data) + sum('label' in r for r in records)}/539 | {count} | {u['tokens']:,} | {u['aic']:.2f} | {u['aic'] / count:.3f} |"
            )
    output += [
        "",
        "The older 589-case runs include 50 short or blank controls. Costs for the 539-case expansions exclude the 40 previously graded transcripts per judge. Missing usage is not free usage.",
    ]
    paired = Counter(
        (a1[k]["status"] == "departure", s1[k]["status"] == "departure") for k in data
    )
    output += [
        "",
        f"Any departure: {paired[True, True]} both, {paired[True, False]} Astra only, {paired[False, True]} Sol only, {paired[False, False]} neither. Both model and rubric changed; agreement is not accuracy.",
        "",
        "Stage 0: 30 hand-authored fixed lists, no separate benchmark inference calls. 3.1 separates mechanical length diagnostics from content. Both stages used 8,192 output tokens maximum. Neither the initial 40-case replay nor the original Sol journal recorded usage. Costs above are [GitHub rate card](https://docs.github.com/en/copilot/reference/copilot-billing/models-and-pricing) estimates based on returned tokens, not invoices. Excludes development time, coding assistant use and other experiments.",
    ]
    return "\n".join(output) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    text = report()
    print(text)
    if args.save:
        (sol.OUT / "comparison.md").write_text(text)
