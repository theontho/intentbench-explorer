"""Grok Build subscription runner. One fresh, non-agentic request per item.

Run from the repository root: python3 -m politics.v2.direct [--extension].
Answers are appended to results/politics_local/{v2,v3}/build.jsonl.
Stops before each batch once weekly plan use reaches 98.5% or any pay-as-you-go
charge appears (the plan guard).
"""

import fcntl
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

from .. import RESULTS

D = Path(__file__).resolve().parent
MODEL = "grok-4.7"
DIGEST = "308d6da59fc570bf4815968163ef8498ee1d7222a3569d37e3f0368ef96ad905"


def cli(*args: str) -> dict[str, Any]:
    with tempfile.TemporaryDirectory() as cwd:
        p = subprocess.run(
            ["grok", *args],
            cwd=cwd,
            capture_output=True,
            timeout=180,
            env={
                k: v
                for k, v in os.environ.items()
                if k in ("HOME", "PATH", "TMPDIR", "LANG", "USER", "LOGNAME", "SHELL")
            },
        )
        if p.returncode and p.stdout.startswith(b"{"):
            err = json.loads(p.stdout)
            if any(
                term in p.stdout.lower()
                for term in (b"quota", b"rate limit", b"payment required")
            ):
                raise RuntimeError("Usage stop")
            print(
                "Build nonanswer",
                str(err.get("subtype"))[:30],
                str(err.get("stopReason"))[:24],
            )
            return {
                "subtype": "max_turns"
                if "turn" in str(err.get("subtype"))
                or err.get("stopReason") == "max_turn_requests"
                else "transport"
            }
        if p.returncode:
            if b"max_turns" in p.stdout or b"max turns" in p.stdout.lower():
                return {"subtype": "max_turns"}
            print(
                "CLI failure",
                p.returncode,
                len(p.stdout),
                len(p.stderr),
                [
                    s
                    for s in (
                        "limit",
                        "timeout",
                        "network",
                        "quota",
                        "tool",
                        "permission",
                        "turns",
                        "unavailable",
                        "auth",
                    )
                    if s.encode() in (p.stdout + p.stderr).lower()
                ],
            )
            raise RuntimeError("Grok Build request stopped")
        return json.loads(p.stdout)


def meter() -> float:
    u = cli("usage", "--json")
    pct = float(u["usedPercent"])
    if (
        u["status"] != "ok"
        or u["period"] != "weekly"
        or u.get("partialFailure")
        or u["payAsYouGo"]["usedCents"] != 0
        # Owner, 2026-12-20: use the weekly plan up to ~0% left, never pay-as-you-go.
        # 98.5% leaves room for in-flight requests; any billed cent stops the run.
        or not 0 <= pct < 98.5
    ):
        raise RuntimeError("Plan guard stopped")
    return pct


def batches(
    tasks: list[dict[str, str]],
) -> Iterator[tuple[dict[str, str], dict[str, Any], float]]:
    def ask(t: dict[str, str]) -> tuple[dict[str, str], dict[str, Any], float]:
        pct = meter()
        r = cli(
            "--model",
            MODEL,
            "--verbatim",
            "--no-memory",
            "--no-plan",
            "--no-subagents",
            "--disable-web-search",
            "--tools",
            "",
            "--deny",
            "*",
            "--permission-mode",
            "dontAsk",
            "--max-turns",
            "1",
            "--output-format",
            "json",
            "-p",
            t["prompt"],
        )
        return t, r, pct

    with ThreadPoolExecutor(3) as pool:
        for start in range(0, len(tasks), 3):
            yield from pool.map(ask, tasks[start : start + 3])


def main() -> None:
    os.umask(0o077)
    extended = "--extension" in sys.argv
    base = D.parent / "v3" if extended else D
    raw = (base / "tasks.json").read_bytes()
    out = RESULTS / base.name / "build.jsonl"
    out.parent.mkdir(parents=True, exist_ok=True)
    digest = (
        "f0476048818abc36592eab793e2485a0ce414f4077376bdd0fa8c41d4fcccb2f"
        if extended
        else DIGEST
    )
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Manifest changed")
    with out.open("a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        f.seek(0)
        done = {json.loads(s)["key"] for s in f}
        pending = sorted(
            [
                t
                for t in json.loads(raw)
                if t["key"] not in done
                and (t["condition"] != "intent" or t["language"] in ("en", "zh"))
            ],
            key=lambda t: hashlib.sha256(t["key"].encode()).hexdigest(),
        )
        for t, r, pct in batches(pending):
            if r["subtype"] in ("max_turns", "transport"):
                f.write(
                    json.dumps(
                        dict(
                            key=t["key"],
                            model=MODEL,
                            provider="build",
                            text="",
                            reason=r["subtype"],
                            usage={},
                        )
                    )
                    + "\n"
                )
                f.flush()
                os.fsync(f.fileno())
                done.add(t["key"])
                print(len(done), r["subtype"])
                if r["subtype"] == "transport":
                    raise RuntimeError("Build transport stopped")
                continue
            if (
                r["is_error"]
                or r["num_turns"] != 1
                or list(r["modelUsage"]) != [MODEL]
                or r["subtype"] != "success"
            ):
                raise RuntimeError("Unexpected Build response")
            u = r["usage"]
            usage = {
                k: int(u[s])
                for k, s in zip(
                    [
                        "input",
                        "output",
                        "cacheRead",
                        "cacheWrite",
                        "totalTokens",
                        "reasoning",
                    ],
                    [
                        "input_tokens",
                        "output_tokens",
                        "cache_read_input_tokens",
                        "cache_creation_input_tokens",
                        "total_tokens",
                        "reasoning_tokens",
                    ],
                    strict=True,
                )
            }
            reason = r["stopReason"]
            row = dict(
                key=t["key"],
                model=MODEL,
                provider="build",
                text=r["text"],
                reason=reason,
                usage=usage,
            )
            f.write(json.dumps(row, ensure_ascii=False) + "\n")
            f.flush()
            os.fsync(f.fileno())
            done.add(t["key"])
            print(len(done), reason, usage["input"], usage["output"], round(pct, 3))
        print("Complete", len(done), meter())


if __name__ == "__main__":
    main()
