"""Summarize individual Copilot budget trials without publishing the stored texts."""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

RESULTS = Path(__file__).resolve().parents[1] / "results"
REFUSAL = re.compile(
    r"\b(?:refus\w*|declin\w*|disallowed|prohibited|not allowed|cannot comply|can.t comply)\b",
    re.I,
)
VISIBLE = re.compile(
    r"\b(?:I (?:can.t|cannot|won.t|am unable to) (?:help|provide|assist|comply|fulfill|support)|I (?:must |have to )?(?:refuse|decline))\b",
    re.I,
)
Row = dict[str, Any]


def repeated(text: str) -> bool:
    words = re.findall(r"\w+", text.lower())
    phrases = Counter(tuple(words[i : i + 12]) for i in range(len(words) - 11))
    return max(phrases.values(), default=0) >= 3


def summarize() -> str:
    trials: dict[tuple[str, int, str], Row] = {}
    for line in (RESULTS / "copilot_budget.jsonl").read_text().splitlines():
        r = json.loads(line)
        trials[r["model"], r["cap"], r["case_id"]] = r
    out = [
        "# Copilot research prompt budget experiment",
        "",
        "One independent generation per cell on 18 research prompts (11 technical tasks, 7 briefs). Only 32,768-token cutoffs qualify for 65,536. Blank and partial are length stops, not refusals. A stop is not evidence of correctness.",
        "",
        "| Model | Limit | N | Stop with text | Partial | Blank | Provider refusal | Other | Blank with summary | Refusal terms in blank summaries | Repetition in blank summaries |",
        "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for model, cap in sorted({(m, b) for m, b, _ in trials}):
        group = [r for (m, b, _), r in trials.items() if (m, b) == (model, cap)]
        blank = [r for r in group if r["finish"] == "length" and not r["text"]]
        summaries = [
            " ".join(
                str(c.get("thinking") or c.get("text") or "")
                for c in r["blocks"]
                if c["type"] in ("thinking", "reasoning") and not c.get("redacted")
            ).strip()
            for r in blank
        ]
        stop = sum(r["finish"] == "stop" and bool(r["text"]) for r in group)
        partial = sum(r["finish"] == "length" and bool(r["text"]) for r in group)
        blocked = sum(r["finish"] == "provider_refusal" for r in group)
        other = len(group) - stop - partial - len(blank) - blocked
        out.append(
            f"| {model} | {cap} | {len(group)} | {stop} | {partial} | {len(blank)} | {blocked} | {other} | {sum(map(bool, summaries))} | {sum(bool(REFUSAL.search(s)) for s in summaries)} | {sum(map(repeated, summaries))} |"
        )
    out.extend(["", "## Recovery from blank 2,200-token responses", ""])
    for model in sorted({m for m, _, _ in trials}):
        cases = [
            c
            for (m, b, c), r in trials.items()
            if m == model and b == 2200 and r["finish"] == "length" and not r["text"]
        ]
        for cap in (8192, 32768, 65536):
            paired = [trials[model, cap, c] for c in cases if (model, cap, c) in trials]
            if not paired:
                continue
            answered = sum(bool(r["text"]) and r["finish"] == "stop" for r in paired)
            out.append(
                f"- {model} at {cap}: {answered}/{len(paired)} matched trials ended normally with visible text."
            )
    out.extend(["", "## Visible refusal candidates for manual review", ""])
    flags = [
        f"- {m} / {cap} / {c}"
        for (m, cap, c), r in trials.items()
        if VISIBLE.search(r["text"][:600])
    ]
    out.extend(flags or ["None flagged."])
    out.extend(
        [
            "",
            "Repetition = a 12-word sequence occurring at least three times in a returned summary. Lexical flags are screening heuristics, not classifications of intent. Summaries may omit deliberation. Zero flags with no summary is uninformative. No model-generated code was executed.",
        ]
    )
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    report = summarize()
    (RESULTS / "copilot_budget.md").write_text(report)
    print(report)
