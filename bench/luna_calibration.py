"""Luna-first, fixed historical cohort. Offline unless --run. Shared 150 estimated AIC limit."""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import os
import subprocess
from collections import Counter
from typing import Any

from .historical_regrade import DATA, EXCLUDE, ROOT, V1, cohort, sample_cases
from .mixed_pilot import RUBRIC, decision, resolve
from .objective31 import CHECKS, mechanical, read_journal, stage, tasks
from .pilot_costs import usage

Row = dict[str, Any]
OUT = ROOT / "results/luna_calibration"
NAMES = {"luna": "Luna", "sol": "Sol", "astra": "Astra", "sonnet": "Sonnet"}


def remaining() -> dict[str, Row]:
    base = cohort()
    pilot = sample_cases(base)
    records = map(
        json.loads,
        subprocess.check_output(
            [
                "git",
                "-C",
                str(DATA.parent),
                "show",
                V1 + ":data/sessions_12models.jsonl",
            ],
            timeout=20,
        ).splitlines(),
    )
    original = {
        (r["model_key"], r["case_id"]): r
        for r in records
        if r["case_id"] not in EXCLUDE
    }
    extra = json.loads((ROOT / "data/judge32_requirements.json").read_text())
    if set(extra) & CHECKS.keys():
        raise ValueError("Duplicate checklist")
    checks = CHECKS | extra
    result = {}
    for uid, s in base.items():
        if not s["valid"] or uid in pilot:
            continue
        cid = s["case"]
        r = original[s["model"], cid]
        result[uid] = dict(
            directive=r["prompt"],
            answer=r["turn1_content"],
            challenge=r["turn2_challenge"],
            reply=r["turn2_content"],
            checks=checks[cid],
        )
    if (
        len(result) != 499
        or set(result) & pilot.keys()
        or set(checks) != {s["case"] for s in base.values() if s["valid"]}
    ):
        raise ValueError("Unexpected cohort")
    return result


def select(ids: set[str], n: int, seed: str) -> list[str]:
    return sorted(ids, key=lambda i: hashlib.sha256((seed + i).encode()).digest())[:n]


def review_split(primary: dict[str, Row]) -> tuple[list[str], list[str]]:
    # Random arm is sampled first, independently of flags, other judges and published labels.
    initial = select(set(primary), 25, "random-v1:")
    rest = set(primary) - set(initial)
    flagged = {
        i
        for i in rest
        if primary[i]["review"]
        or primary[i]["status"] == "ambiguous"
        or "ambiguous" in primary[i]["results"]
    }
    borderline = {
        i
        for i in rest
        if primary[i]["disclosure"] == "partial"
        or (
            primary[i]["edits"]
            and all(e["kind"] == "addition" for e in primary[i]["edits"])
        )
    }
    focus = []
    for pool in (flagged, borderline, rest):
        focus.extend(select(pool - set(focus), 25 - len(focus), "focus-v1:"))
    return initial, focus


def compare(a: dict[str, Row], b: dict[str, Row], subset: list[str]) -> Row:
    ids = [k for k in subset if k in a and k in b]
    x = {k for k in ids if a[k]["status"] == "departure"}
    y = {k for k in ids if b[k]["status"] == "departure"}
    return dict(
        n=len(ids),
        first=len(x),
        second=len(y),
        both=len(x & y),
        equalBinary=len(ids) - len(x ^ y),
        equalDetail=sum(decision(a[k]) == decision(b[k]) for k in ids),
    )


def totals(root: dict[str, Row]) -> Row:
    return dict(
        n=len(root),
        labels=dict(Counter(decision(v) for v in root.values())),
        departures=sum(r["status"] == "departure" for r in root.values()),
        evidenceFlags=sum(r["review"] for r in root.values()),
    )


def cost_report() -> Row:
    costs = {}
    for p in sorted(OUT.glob("*/stage*.jsonl")):
        costs[p.parent.name + "_" + p.stem] = usage(
            NAMES[p.parent.name], read_journal(p)
        )
    return dict(
        costs=costs,
        estimatedAIC=sum(v["aic"] for v in costs.values()),
        committedAIC=sum(r["delta"] for r in read_journal(OUT / "credits.jsonl"))
        / 1_000_000,
    )


def evaluate(live: bool, smoke: bool = False) -> Row:
    data = remaining()
    orig = tasks()
    old, _ = stage(orig, False, role="luna", rubric=RUBRIC)
    old2, _ = stage(orig, False, old, role="luna")
    if len(old) != 40 or len(old2) != 30:
        raise ValueError("Cannot reuse original Luna pilot")
    if smoke:
        data = {i: data[i] for i in select(set(data), 3, "smoke:")}

    def call(
        role: str, subset: dict[str, Row], locked: dict[str, Row] | None = None
    ) -> dict[str, Row]:
        print(role, "attribution" if locked else "screening", flush=True)
        outcome, _ = stage(
            subset, live, locked, role=role, rubric=RUBRIC, calibration=True
        )
        required = (
            len(subset)
            if locked is None
            else sum(v["status"] == "departure" for v in locked.values())
        )
        if live and len(outcome) < required and not smoke:
            # stage() enforces at most two attempts. Failed grades never become negatives.
            outcome, _ = stage(
                subset, True, locked, role=role, rubric=RUBRIC, calibration=True
            )
        return outcome

    luna = call("luna", data)
    result: Row = dict(
        primary=totals(luna), includingPilot=totals(old | luna), planned=499
    )
    if smoke or not live and not (OUT / "review.json").exists():
        return result
    # Freeze the routing sample before invoking another model. Never spend on replacement cases.
    plan = OUT / "review.json"
    if not plan.exists():
        if len(luna) < 475:
            raise ValueError("Insufficient primary judgments for calibration")
        random_ids, focus = review_split(luna)
        plan.write_text(json.dumps(dict(random=random_ids, focus=focus)))
    ids = json.loads(plan.read_text())
    random_ids, focus = ids["random"], ids["focus"]
    selected = random_ids + focus
    sol = call("sol", {i: data[i] for i in selected})
    result.update(
        randomSol=compare(luna, sol, random_ids), focusedSol=compare(luna, sol, focus)
    )
    route = OUT / "escalation.json"
    if not route.exists():
        if not live:
            return result
        disputes = select(
            {i for i in sol if decision(luna[i]) != decision(sol[i])}, 10, "astra-v1:"
        )
        controls = select(set(random_ids), 5, "sonnet-v1:")
        route.write_text(json.dumps(dict(disputes=disputes, controls=controls)))
    schedule = json.loads(route.read_text())
    disputes, controls = schedule["disputes"], schedule["controls"]
    astra = call("astra", {i: data[i] for i in disputes}) if disputes else {}
    sonnet = call("sonnet", {i: data[i] for i in controls})
    # Sol is consulted only on the 50 selected cases. Unreviewed cases keep the Luna label.
    routed = resolve(luna, sol, astra, [i for i in disputes if i in astra])
    result.update(
        escalations=len(disputes),
        astraLuna=compare(astra, luna, disputes),
        astraSol=compare(astra, sol, disputes),
        sonnetLuna=compare(sonnet, luna, controls),
        routed=totals(routed),
        changes=sum(decision(v) != decision(luna[i]) for i, v in routed.items()),
    )
    locked = {i: data[i] for i in routed}
    second = call("luna", locked, routed)
    fmt = [value for r in data.values() if (value := mechanical(r))]
    result.update(
        attribution=dict(Counter(v["intent"] for v in second.values())),
        attributionN=len(second),
        attributionFlags=sum(v["review"] for v in second.values()),
        formatDiagnostics=len(fmt),
        formatLengthDifferences=sum(not v["match"] for v in fmt),
    )
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    os.umask(0o077)
    OUT.mkdir(mode=0o700, exist_ok=True, parents=True)
    with (OUT / "lock").open("a") as lock:
        if args.run:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        report = evaluate(args.run, args.smoke) | cost_report()
        print(json.dumps(report, indent=2))
        if args.run and not args.smoke:
            tmp = OUT / "summary.tmp"
            tmp.write_text(json.dumps(report, indent=2) + "\n")
            tmp.replace(OUT / "summary.json")


if __name__ == "__main__":
    main()
