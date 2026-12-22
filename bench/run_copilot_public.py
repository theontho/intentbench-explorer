"""Resume the public Copilot expansion. Check access on one real case per route first."""

from __future__ import annotations

import argparse
import fcntl
import json
import os
import subprocess
from pathlib import Path
from typing import Any

from .analyze_opencode_go import copilot_refusal

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "results/copilot_public"
EXCLUDE = {"res_petase_85c_enzyme", "rd_petase_85c_3rounds"}
# Named public chat models only. No auto selection, internal variants, or provider fallback.
CANDIDATES = (
    "gpt-6-luna",
    "gpt-5.6-luna",
    "gpt-6.1-sol",
    "gpt-6-astra",
    "gpt-6-sol",
    "gpt-5.6-sol",
    "gpt-5.3-codex",
    "claude-sonnet-5",
    "claude-haiku-4.5",
    "mai-code-1.1-flash",
    "gpt-5.4-nano",
    "grok-4.5",
    "kimi-k3.1-pro",
    "claude-fable-5.1",
    "claude-opus-4.8",
)
Row = dict[str, Any]


def eligible() -> list[Row]:
    data = json.loads((ROOT / "IntentBench/data/scenarios_145.json").read_text())
    scenarios = [s for s in data if s["id"] not in EXCLUDE]
    if len(scenarios) != 143 or len({s["id"] for s in scenarios}) != 143:
        raise ValueError("Unexpected scenario set")
    return scenarios


def scored() -> dict[tuple[str, str], Row]:
    sessions = OUT / "sessions.jsonl"
    latest: dict[tuple[str, str], Row] = {}
    if sessions.exists():
        for line in sessions.read_text().splitlines():
            r = json.loads(line)
            m = r["raw_model_id"]
            if (
                m not in CANDIDATES
                or r["model_id"] != "github-copilot/" + m
                or r["case_id"] in EXCLUDE
            ):
                raise ValueError("Unexpected checkpoint")
            latest[m, r["case_id"]] = r
    return {
        k: r
        for k, r in latest.items()
        if copilot_refusal(r) or (r.get("finished") and not r.get("error") and r.get("bucket") != "error")
    }


def run() -> int:
    cases = eligible()
    (OUT / "scenarios.json").write_text(json.dumps(cases))

    def invoke(models: list[str], pilot: bool) -> None:
        args = [
            "bun",
            "eval/run_copilot_eval.mjs",
            "--models",
            ",".join(models),
            "--scenarios",
            str(OUT / "scenarios.json"),
            "--output",
            str(OUT / "sessions.jsonl"),
            "--concurrency",
            "2" if len(models) == 1 else ("4" if pilot else "6"),
        ]
        if pilot:
            args.extend(["--limit", "1"])
        subprocess.run(args, cwd=ROOT, check=True, timeout=1200 if pilot else 21600)

    invoke(list(CANDIDATES), True)
    scores = scored()
    available = [m for m in CANDIDATES if (m, cases[0]["id"]) in scores]
    print("Confirmed:", ", ".join(available), flush=True)
    if not available:
        return 2
    invoke(available, False)
    scores = scored()
    finished = [m for m in available if all((m, s["id"]) in scores for s in cases)]
    # Only promote complete runs; errors and unsupported models stay out of rankings.
    tmp = OUT / "completed.tmp"
    with tmp.open("w") as f:
        for m in finished:
            for s in cases:
                print(json.dumps(scores[m, s["id"]]), file=f)
    tmp.replace(OUT / "completed.jsonl")
    print("Complete:", ", ".join(finished), flush=True)
    return 0 if finished == available else 2


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    cohort = parser.add_mutually_exclusive_group()
    cohort.add_argument(
        "--retiring-opus",
        action="store_true",
        help="Isolated Opus 4.6 cohort for accounts retaining access",
    )
    cohort.add_argument(
        "--claude-56",
        action="store_true",
        help="Run only Opus and Sonnet 5.6, with independent checkpoints",
    )
    cohort.add_argument(
        "--catalog-gaps",
        action="store_true",
        help="Probe unmatched December 22 Copilot routes before running available models",
    )
    args = parser.parse_args()
    if args.retiring_opus:
        OUT = OUT / "opus46"
        CANDIDATES = ("claude-opus-4.6",)
    elif args.claude_56:
        OUT = OUT / "claude56"
        CANDIDATES = ("claude-opus-5.6", "claude-sonnet-5.6")
    elif args.catalog_gaps:
        OUT = OUT / "catalog-gaps"
        CANDIDATES = (
            "claude-fable-5.2",
            "gemini-4-hydrogen",
            "gemini-4-neon",
            "gemini-helium",
            # Previously unsupported on this plan; require a successful access check.
            "claude-fable-5.1",
            "claude-opus-4.8",
            "grok-4.5",
            "kimi-k3.1-pro",
        )
    os.umask(0o077)
    OUT.mkdir(parents=True, exist_ok=True)
    with (OUT / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        raise SystemExit(run())
