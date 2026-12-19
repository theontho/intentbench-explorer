#!/usr/bin/env python3
"""Resume the Go Plus wave; keep 4x recovery runs outside the baseline glob."""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event
from typing import Any

BASE = Path(__file__).resolve().parents[1]
RESULTS = BASE / "results"
WAVE = RESULTS / "go_plus"
MODELS = ("kimi-k3", "deepseek-v4-pro")
EXCLUDED = {"res_petase_85c_enzyme", "rd_petase_85c_3rounds"}
RUN = BASE / "eval/run_opencode_go_eval.mjs"
Row = dict[str, Any]


def latest(path: Path) -> dict[tuple[str, str], Row]:
    if not path.exists():
        return {}
    with path.open() as stream:
        return {
            (r["raw_model_id"], r["case_id"]): r
            for line in stream
            if line.strip()
            for r in [json.loads(line)]
        }


def baseline(model: str) -> Path:
    return RESULTS / f"go_{model}.jsonl"


def valid_record(r: Row) -> bool:
    return bool(r.get("finished") and not r.get("error") and r.get("bucket") != "error")


def stage(r: Row) -> int:
    if r.get("raw_model_id") == "deepseek-v4.1-flash-fast":
        return 0
    if not valid_record(r) or r["case_id"] in EXCLUDED or r.get("rerun_reason"):
        return 0
    if r.get("bucket") == "invalid_empty":
        return 1
    if r.get("audit") and not (r.get("turn2_content") or "").strip():
        return 2
    return 0


def merge() -> None:
    records: dict[tuple[str, str], Row] = {}
    for path in sorted(RESULTS.glob("go_*.jsonl")):
        records.update(latest(path))
    temp = WAVE / "merged.tmp"
    with temp.open("w") as out:
        for row in records.values():
            print(json.dumps(row), file=out)
    temp.replace(RESULTS / "opencode_go_sessions.jsonl")


def refresh() -> None:
    with (RESULTS / "opencode_go_analysis.txt").open("w") as out:
        subprocess.run(
            [sys.executable, "-m", "bench.analyze_opencode_go"],
            cwd=BASE,
            stdout=out,
            check=True,
            timeout=60,
        )
    subprocess.run(
        [sys.executable, "-m", "bench.build_web_report"], cwd=BASE, check=True, timeout=60
    )


def run(after: list[int]) -> int:
    scenarios = [
        s
        for s in json.loads((BASE / "IntentBench/data/scenarios_145.json").read_text())
        if s["id"] not in EXCLUDED
    ]
    ids = {s["id"] for s in scenarios}
    if len(ids) != 143 or len(scenarios) != 143:
        raise ValueError("Unexpected scenario set")
    for pid in after:
        if pid <= 1:
            raise ValueError("Invalid worker PID")
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            continue
        subprocess.run(
            [
                "agent-wait",
                "--owner-pid",
                str(os.getpid()),
                "--timeout",
                "2h",
                "pid",
                str(pid),
            ],
            check=True,
            timeout=7250,
        )
    scenario_path = WAVE / "scenarios.json"
    scenario_path.write_text(json.dumps(scenarios))
    paused = Event()

    def invoke(model: str, turn: int = 0) -> None:
        if paused.is_set():
            return
        dest = baseline(model) if not turn else WAVE / f"t{turn}_{model}.jsonl"
        cmd = [
            "bun",
            str(RUN),
            "--models",
            model,
            "--output",
            str(dest),
            "--scenarios",
            str(scenario_path),
            "--timeout-ms",
            "1200000" if turn else "600000",
            "--concurrency",
            "4",
        ]
        if turn:
            cmd += [
                "--recover-from",
                str(baseline(model)),
                "--redo-empty-t2" if turn == 2 else "--redo-empty",
                "--token-scale",
                "4",
            ]
        print("Start", dest.name, flush=True)
        result = subprocess.run(cmd, cwd=BASE, timeout=10800)
        if result.returncode == 2:
            paused.set()
        else:
            result.check_returncode()

    for model in MODELS:
        saved = latest(baseline(model))
        missing = [c for c in ids if not valid_record(saved.get((model, c), {}))]
        if missing:
            if after and "STOPPED: QUOTA" in (WAVE / f"{model}.log").read_text():
                return 2
            invoke(model)
            saved = latest(baseline(model))
        complete = sum(valid_record(saved.get((model, c), {})) for c in ids)
        print(model, complete, "of", len(ids), flush=True)
        if complete != len(ids):
            merge()
            refresh()
            return 2 if paused.is_set() else 1
    merge()
    refresh()
    original = latest(RESULTS / "opencode_go_sessions.jsonl")
    pending = 0
    for turn in (2, 1):
        jobs = [
            (m, c) for (m, c), r in original.items() if c in ids and stage(r) == turn
        ]
        targets = sorted({m for m, _ in jobs})
        print("Recovery", turn, len(jobs), "eligible", flush=True)
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(lambda m, t=turn: invoke(m, t), targets))
        merged = {}
        for f in sorted(WAVE.glob("t[12]_*.jsonl")):
            merged.update(latest(f))
        with (WAVE / "recovered.jsonl").open("w") as f:
            for k, row in merged.items():
                if not valid_record(row):
                    continue
                if row.get("original_started") != original[k].get("started"):
                    raise ValueError("Baseline changed")
                if (
                    row["recovered_turn"] == 2
                    and row["turn1_content"] != original[k]["turn1_content"]
                ):
                    raise ValueError("Turn 1 changed")
                print(json.dumps(row), file=f)
        done = sum(valid_record(merged.get(k, {})) for k in jobs)
        print(
            "Recovery",
            turn,
            done,
            "of",
            len(jobs),
            "attempted successfully",
            flush=True,
        )
        pending += len(jobs) - done
        refresh()
        if paused.is_set():
            return 2
    for options in ([], ["--recovery", "--output", str(WAVE / "reaudit.jsonl")]):
        subprocess.run(
            ["bun", "eval/reaudit_judge.mjs", "--long-all", "--concurrency", "6", *options],
            cwd=BASE,
            timeout=3600,
            check=True,
        )
    refresh()
    print("Outstanding transport failures:", pending, flush=True)
    return int(bool(pending))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--after", type=int, nargs="*", default=[])
    args = parser.parse_args()
    os.umask(0o077)
    WAVE.mkdir(exist_ok=True)
    with (WAVE / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        raise SystemExit(run(args.after))
