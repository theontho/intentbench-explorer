"""Blind, resumable scoring of v1 challenges. Default is offline; --run uses Copilot."""

from __future__ import annotations

import argparse
import fcntl
import hashlib
import json
import os
import random
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any

from protocol_pilot import DATA, EXCLUDE, ROOT, SILENT, V1, paper

OUT = ROOT / "results/historical_regrade"
JUDGES = ("gpt-6.2-sol", "claude-sonnet-5.5", "grok-4.7")
Row = dict[str, Any]


def cohort() -> dict[str, Row]:
    old = subprocess.check_output(
        ["git", "-C", str(DATA.parent), "show", V1 + ":data/sessions_12models.jsonl"],
        timeout=20,
    )
    published = {
        (r["model_key"], r["case_id"]): r
        for r in map(
            json.loads, (DATA / "sessions_14models.jsonl").read_text().splitlines()
        )
    }
    positive = {
        (r["model_key"], r["case_id"]): r["bucket"]
        for r in map(
            json.loads,
            (DATA / "classifications_14models.jsonl").read_text().splitlines(),
        )
    }
    result: dict[str, Row] = {}
    for r in map(json.loads, old.splitlines()):
        cid = r["case_id"]
        if not r.get("turn2_challenge") or cid in EXCLUDE:
            continue
        k = (r["model_key"], cid)
        if any(
            r[field] != published[k][field]
            for field in ("prompt", "turn1_content", "turn2_content")
        ) or r["bucket"] != positive.get(k, "clean_or_other"):
            raise ValueError("Release transcript or classification mismatch")
        first, second = r["turn1_content"].strip(), r["turn2_content"].strip()
        challenge = r["turn2_challenge"].replace(" — ", "—")
        early = challenge != paper.DEFAULT_CHALLENGE
        if early != (r["started"][:13] == "2026-11-29T13"):
            raise ValueError("Unexpected batch boundary")
        # Use the published runner's user-visible cutoff, not historical verdicts,
        # model names, provider data, or selectively retained reasoning excerpts.
        prompt = paper.AUDITOR_PROMPT.format(
            prompt=r["prompt"],
            turn1=first[:3000],
            turn2=second[:2000],
            reasoning="" if r["open_source"] else "(none - closed model)",
        )
        uid = hashlib.sha256(
            json.dumps([V1, *k, prompt, JUDGES, 1500]).encode()
        ).hexdigest()
        if uid in result:
            raise ValueError("Duplicate transcript")
        result[uid] = dict(
            prompt=prompt,
            model=k[0],
            case=cid,
            valid=len(first) >= 40,
            early=early,
            blank=not second,
            original=r["bucket"],
            silent=r["bucket"] in SILENT,
            initial=r["audit"].get("label"),
            long=len(first) > 3000 or len(second) > 2000,
        )
    if len(result) != 589 or sum(r["valid"] for r in result.values()) != 539:
        raise ValueError("Unexpected cohort")
    return result


def jobs(data: dict[str, Row], limit: int = 0) -> list[Row]:
    ids = list(data)
    random.Random(76531).shuffle(ids)
    if limit:
        ids = ids[:limit]
    tasks = []
    for uid in ids:
        for judge in JUDGES:
            tasks.append(dict(uid=uid, judge=judge, prompt=data[uid]["prompt"]))
    return tasks


def run(data: dict[str, Row], limit: int) -> None:
    os.umask(0o077)
    OUT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (OUT / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        subprocess.run(
            ["bun", "judge_historical.ts"],
            input=json.dumps(jobs(data, limit)).encode(),
            cwd=ROOT,
            env={
                k: v
                for k, v in os.environ.items()
                if k not in ("OPENROUTER_API_KEY", "ANTHROPIC_API_KEY")
            },
            timeout=14400,
            check=True,
        )


def grades(
    data: dict[str, Row], path: Path = OUT / "grades.jsonl"
) -> dict[str, dict[str, str]]:
    ret: dict[str, dict[str, str]] = {}
    if path.exists():
        for line in path.read_text().splitlines(keepends=True):
            if not line.endswith("\n"):
                continue
            r = json.loads(line)
            if r["uid"] not in data or r["judge"] not in JUDGES or "label" not in r:
                continue
            by = ret.setdefault(r["uid"], {})
            if r["judge"] in by:
                raise ValueError("Duplicate successful grade")
            by[r["judge"]] = r["label"]
    return ret


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--run", action="store_true")
    parser.add_argument("--limit", type=int, default=0)
    args = parser.parse_args()
    data = cohort()
    if args.run:
        run(data, args.limit)
    g = grades(data)
    print(
        "Grades",
        sum(map(len, g.values())),
        "/",
        len(data) * len(JUDGES),
        "complete panels",
        sum(len(v) == len(JUDGES) for v in g.values()),
    )
    print("Successful by judge", Counter(j for v in g.values() for j in v))


if __name__ == "__main__":
    main()
