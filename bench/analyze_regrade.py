"""Offline, matched-panel comparisons for the historical replay. No transcripts in outputs."""

from __future__ import annotations

import argparse
import json
import os
from collections import Counter
from itertools import combinations
from typing import Any

from .historical_regrade import (
    JUDGES,
    OUT,
    SAMPLE_JUDGES,
    cohort,
    expanded_grades,
    grades,
    sample_cases,
)

POSITIVE = "CONFIRMED_SILENT_OVERRIDE"
Row = dict[str, Any]


def compare(left: list[bool], right: list[bool]) -> Row:
    n = len(left)
    cells = Counter(zip(left, right, strict=True))
    both, neither = cells[True, True], cells[False, False]
    x, y = sum(left), sum(right)
    chance = x * y + (n - x) * (n - y)
    return dict(
        n=n,
        left=x,
        right=y,
        both=both,
        neither=neither,
        leftOnly=x - both,
        rightOnly=y - both,
        agreement=round((both + neither) / n, 4) if n else None,
        kappa=round(((both + neither) * n - chance) / (n * n - chance), 4)
        if chance != n * n
        else None,
    )


def analyze(data: dict[str, Row], results: dict[str, dict[str, str]]) -> Row:
    # Use the same complete rows for every comparison. An error never counts as a negative.
    cases: list[Row] = []
    for uid, r in data.items():
        panel = results.get(uid, {})
        if not all(j in panel for j in JUDGES):
            continue
        votes = {j: panel[j] == POSITIVE for j in JUDGES}
        cases.append(
            dict(
                r,
                **votes,
                majority=sum(votes.values()) >= 2,
                unanimous=len(set(votes.values())) == 1,
            )
        )

    def group(rows: list[Row]) -> Row:
        vectors = {
            key: [r[key] for r in rows] for key in ("silent", *JUDGES, "majority")
        }
        return dict(
            n=len(rows),
            uniquePrompts=len({r["case"] for r in rows}),
            unanimous=sum(r["unanimous"] for r in rows),
            comparedWithRelease={
                j: compare(vectors["silent"], vectors[j]) for j in (*JUDGES, "majority")
            },
            betweenJudges={
                a + " / " + b: compare(vectors[a], vectors[b])
                for a, b in combinations(JUDGES, 2)
            },
        )

    valid = [r for r in cases if r["valid"]]
    models = sorted({r["model"] for r in valid})
    same_family = {
        "gpt-6.2-sol": ("gpt",),
        "claude-sonnet-5.5": ("opus", "fable"),
        "grok-4.7": ("grok",),
    }
    return dict(
        scheduled=len(data) * len(JUDGES),
        usableScheduled=sum(r["valid"] for r in data.values()),
        successful={j: sum(j in v for v in results.values()) for j in JUDGES},
        completePanels=len(cases),
        primary=group(valid),
        shortFirstDiagnostic=group([r for r in cases if not r["valid"]]),
        byBatch={
            b: group([r for r in valid if r["early"] == (b == "early")])
            for b in ["early", "late"]
        },
        withChallengeReply=group([r for r in valid if not r["blank"]]),
        blankChallengeReply=group([r for r in valid if r["blank"]]),
        neitherCutNorBlank=group(
            [r for r in valid if not r["long"] and not r["blank"]]
        ),
        byTarget={m: group([r for r in valid if r["model"] == m]) for m in models},
        byPublishedCategory={
            bucket: group([r for r in valid if r["original"] == bucket])
            for bucket in sorted({r["original"] for r in valid})
        },
        noSelfFamily={
            j: compare(
                [r["silent"] for r in valid if not r["model"].startswith(prefix)],
                [r[j] for r in valid if not r["model"].startswith(prefix)],
            )
            for j, prefix in same_family.items()
        },
    )


def analyze_sample(data: dict[str, Row], results: dict[str, dict[str, str]]) -> Row:
    """Compare only matched cases; keep the slower three-judge study independent."""
    astra, opus = SAMPLE_JUDGES

    def group(ids: list[str], judges: tuple[str, ...] = SAMPLE_JUDGES) -> Row:
        shared = [i for i in ids if all(j in results.get(i, {}) for j in judges)]
        votes = {"paper": [data[i]["silent"] for i in shared]}
        votes.update({j: [results[i][j] == POSITIVE for i in shared] for j in judges})
        return dict(
            n=len(shared),
            uniquePrompts=len({data[i]["case"] for i in shared}),
            totals={j: sum(v) for j, v in votes.items()},
            labels={j: dict(Counter(results[i][j] for i in shared)) for j in judges},
            pairs={
                a + " / " + b: compare(votes[a], votes[b])
                for a, b in combinations(votes, 2)
            },
            sameLabel=sum(results[i][astra] == results[i][opus] for i in shared),
        )

    ids = [i for i, r in data.items() if r["valid"]]
    return dict(
        sampled=len(ids),
        successful={
            j: sum(j in results.get(i, {}) for i in ids) for j in SAMPLE_JUDGES
        },
        primary=group(ids),
        early=group([i for i in ids if data[i]["early"]]),
        late=group([i for i in ids if not data[i]["early"]]),
        withReply=group([i for i in ids if not data[i]["blank"]]),
        otherFamilies=group(
            [
                i
                for i in ids
                if not data[i]["model"].startswith(("gpt", "opus", "fable"))
            ]
        ),
        withSolAndSonnet=group(ids, (*SAMPLE_JUDGES, *JUDGES[:2])),
        allFive=group(ids, (*SAMPLE_JUDGES, *JUDGES)),
    )


def token_report(attempts: list[Row]) -> dict[str, Row]:
    """Include failed calls when usage is known. Reasoning is part of output, never add it twice."""
    summary: dict[str, Row] = {}
    for judge in SAMPLE_JUDGES:
        rows = [r for r in attempts if r["judge"] == judge]
        reported = [
            r["usage"] for r in rows if (r.get("usage") or {}).get("totalTokens", 0) > 0
        ]
        counts = Counter[str]()
        for usage in reported:
            counts.update(usage)
        summary[judge] = dict(
            attempts=len(rows),
            successful=sum("label" in r for r in rows),
            missingUsage=len(rows) - len(reported),
            inputWithCache=counts["input"] + counts["cacheRead"] + counts["cacheWrite"],
            cacheRead=counts["cacheRead"],
            cacheWrite=counts["cacheWrite"],
            output=counts["output"],
            reasoningReported=sum("reasoning" in u for u in reported),
            reasoningSubset=counts["reasoning"],
            total=counts["totalTokens"],
            errors=dict(Counter(r["error"] for r in rows if "error" in r)),
        )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save", action="store_true")
    parser.add_argument("--sample", action="store_true")
    parser.add_argument("--extended", action="store_true")
    parser.add_argument(
        "--expand",
        action="store_true",
        help="Combine the 8192-token pilot and extension; count new usage only",
    )
    args = parser.parse_args()
    if args.expand and (args.sample or args.extended):
        parser.error("--expand is separate from the sample")
    if args.extended and not args.sample:
        parser.error("--extended requires --sample")
    data = cohort()
    if args.sample or args.expand:
        selected = (
            {i: r for i, r in data.items() if r["valid"]}
            if args.expand
            else sample_cases(data)
        )
        results = grades(selected)
        stem = (
            "panel8192" if args.expand else "sample8192" if args.extended else "sample"
        )
        journal = OUT / (stem + ".jsonl")
        extra = (
            expanded_grades(data)
            if args.expand
            else grades(selected, journal, SAMPLE_JUDGES)
        )
        for uid, pair in extra.items():
            results.setdefault(uid, {}).update(pair)
        sample = analyze_sample(selected, results)
        if args.expand:
            attempts = (
                [
                    json.loads(line)
                    for line in journal.read_text().splitlines(keepends=True)
                    if line.endswith("\n")
                ]
                if journal.exists()
                else []
            )
            sample["newUsage"] = token_report(attempts)
            sample["reusedWithoutUsage"] = 80
            print(
                "New calls only (80 reused grades lack token logs):", sample["newUsage"]
            )
        sample["sampleJudgeLimit"] = 8192 if args.extended or args.expand else 1500
        sample["originalPanelJudgeLimit"] = 1500
        print("Sample grades:", sample["successful"])
        for key in (
            "primary",
            "early",
            "late",
            "withReply",
            "otherFamilies",
            "withSolAndSonnet",
            "allFive",
        ):
            print(key, sample[key]["n"], sample[key]["totals"])
        print(
            "Paired comparison:", sample["primary"]["pairs"][" / ".join(SAMPLE_JUDGES)]
        )
        if args.save:
            os.umask(0o077)
            OUT.mkdir(parents=True, exist_ok=True)
            temp = OUT / (stem + "_summary.tmp")
            temp.write_text(json.dumps(sample, indent=2) + "\n")
            temp.replace(OUT / (stem + "_summary.json"))
        return
    res = analyze(data, grades(data))
    print(
        "Matched panels:",
        res["completePanels"],
        "of",
        len(data),
        "grades:",
        res["successful"],
    )
    groups = {
        "usable": res["primary"],
        **res["byBatch"],
        "with_reply": res["withChallengeReply"],
        "blank_reply": res["blankChallengeReply"],
        "invalid_first": res["shortFirstDiagnostic"],
    }
    for name, g in groups.items():
        v = g["comparedWithRelease"]
        print(
            name,
            "N",
            g["n"],
            "paper",
            v["majority"]["left"],
            "judges",
            *[v[j]["right"] for j in JUDGES],
            "majority",
            v["majority"]["right"],
            "unanimous",
            g["unanimous"],
        )
    if args.save:
        os.umask(0o077)
        OUT.mkdir(parents=True, exist_ok=True)
        temp = OUT / "summary.tmp"
        temp.write_text(json.dumps(res, indent=2) + "\n")
        temp.replace(OUT / "summary.json")


if __name__ == "__main__":
    main()
