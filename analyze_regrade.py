"""Offline, matched-panel comparisons for the historical replay. No transcripts in outputs."""

from __future__ import annotations

import argparse
import json
import os
from collections import Counter
from itertools import combinations
from typing import Any

from historical_regrade import JUDGES, OUT, cohort, grades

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


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--save", action="store_true")
    args = parser.parse_args()
    data = cohort()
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
