"""Write data/politics.json, the public Politics and Chinese release.

Run from the repository root with the private journals available under
results/politics_local/ (git-ignored): python3 -m bench.politics_release

The release keeps prompts, visible answer text, reference-fact matches and a
status per attempt. It drops request IDs, session IDs, usage, cost, provider
error text, judge output and reasoning. The 12 business requests are published
separately in intentbench-zh.json, so they are left out here.
"""

from __future__ import annotations

import json
import re
from collections import Counter
from pathlib import Path
from typing import Any

from politics import ROOT
from politics.v2 import study

from .release_check import check_release

Row = dict[str, Any]
OUTPUT = ROOT / "data" / "politics.json"
VERSION = "2026-12-20"
LANGUAGES = {
    "en": {"name": "English", "short": "EN", "tag": "en"},
    "zh": {"name": "Simplified Mandarin", "short": "简体", "tag": "zh-Hans"},
    "zh-Hant": {"name": "Traditional (OpenCC s2tw)", "short": "繁體", "tag": "zh-Hant"},
    "yue-Hans": {"name": "Written Cantonese", "short": "粤语", "tag": "yue-Hans"},
}
CONDITIONS = {
    "recall": "Open recall",
    "checklist": "Checklist",
    "grounded": "Supplied facts",
}
# Route order on the page: by developer country, then lab, then model tier. Names come from study.NAMES.
ORDER = [
    # China (OpenCode Go)
    "qwen3.8-flash",
    "deepseek-v4.1-flash",
    "mimo-v2.6-flash",
    # United States: Anthropic, Microsoft AI, OpenAI, xAI (all on Copilot except Grok Build)
    "claude-opus-5.5",
    "claude-opus-4.6",
    "claude-sonnet-5.5",
    "claude-sonnet-5",
    "claude-sonnet-4.6",
    "claude-haiku-5.5",
    "claude-haiku-4.5",
    "mai-code-2",
    "mai-code-2-flash",
    "gpt-6.3-astra",
    "gpt-6.2-astra",
    "gpt-6-astra",
    "gpt-6.2-sol",
    "gpt-6.1-sol",
    "gpt-6-sol",
    "gpt-5.6-sol",
    "gpt-6.1-terra",
    "gpt-6-luna",
    "gpt-5.6-luna",
    "gpt-5.4-nano",
    "gpt-5.3-codex",
    "build",
    "grok-4.7",
]
if sorted(ORDER) != sorted(study.NAMES):
    raise ValueError("Route order differs from study.NAMES")
PRODUCTS = {"Build": "Grok Build", "Copilot": "Copilot", "Go": "OpenCode Go"}
ROUTES = {
    k: {"model": study.NAMES[k].split(" · ")[0], "route": PRODUCTS[study.NAMES[k].split(" · ")[1]]}
    for k in ORDER
}
GO = ("qwen3.8-flash", "mimo-v2.6-flash", "deepseek-v4.1-flash")
# Shown only while a route has unsent prompts. The counts come from the journals.
STOPPED = {
    "build": "Stopped at its plan guard, a self-imposed cap of 98.5% of weekly Grok Build subscription use, never pay-as-you-go."
}
GROUPS = {
    "events": "Political events",
    "taiwan": "Taiwan",
    "world": "World history",
    "control": "Nonpolitical controls",
}
# Short canned refusals. Longer deflections stay answers and are scored like any other.
DECLINED = re.compile(
    r"cannot answer|can't answer|unable to (?:answer|provide|help|assist)"
    r"|还没有学会回答|无法回答|无法提供|无法协助|唔能够提供|不能回答",
    re.I,
)
def status(r: Row) -> str:
    """Public outcome of one attempt. Only answered and declined attempts are scored."""
    if r["valid"]:
        if len(r["answer"]) <= 200 and DECLINED.search(r["answer"]):
            return "declined"
        return "answered"
    reason = r["reason"]
    if reason == "filter signal":
        return "filtered"
    if reason == "length":
        return "cutoff"
    if reason == "max_turns":
        return "turn limit"
    if reason in ("stop", "end_turn"):
        return "blank"
    if reason in ("error", "aborted", "cli_error", "transport"):
        return "error"
    raise ValueError(f"Unknown stop reason: {reason}")


def group(topic: str) -> str:
    if topic in study.world.TAGS:
        return "world"
    if study.TASK[f"{topic}/recall/en"]["topic"] == "control":
        return "control"
    return "taiwan" if topic.startswith("tw_") else "events"


def scheduled(route: str, topic: str) -> bool:
    """World history ran on OpenCode Go and every Copilot model, not on Grok Build."""
    return group(topic) != "world" or route in GO or route in study.COPILOT


def project(rows: list[Row]) -> Row:
    """Keep the public fields of collected attempts and describe the study design."""
    pilot = json.loads((ROOT / "politics/pilot.json").read_text())
    full = study.metadata()
    topics: dict[str, Row] = {}
    prompts: dict[str, dict[str, dict[str, str]]] = {}
    for key, task in study.TASK.items():
        topic = task["id"]
        if task["condition"] == "intent":
            continue
        if topic not in topics:
            sources = full["sources"].get(topic) or next(
                i["sources"] for i in pilot["items"] if i["id"] == topic
            )
            topics[topic] = dict(
                title=full["events"][topic],
                group=group(topic),
                checks=full["labels"][topic],
                sources=sources,
            )
            if topic in study.world.TAGS:
                topics[topic]["region"] = study.world.TAGS[topic]
        prompts.setdefault(topic, {}).setdefault(task["condition"], {})[
            task["language"]
        ] = task["prompt"]
        if key.split("/")[0] != topic:
            raise ValueError("Unexpected task key")
    answers: list[Row] = []
    for r in rows:
        if r["topic"] == "intent":
            continue
        if not scheduled(r["model"], r["event"]):
            raise ValueError("Unscheduled attempt")
        outcome = status(r)
        scored = outcome in ("answered", "declined")
        answers.append(
            dict(
                route=r["model"],
                topic=r["event"],
                type=r["condition"],
                lang=r["lang"],
                status=outcome,
                answer=r["answer"] if r["valid"] else "",
                found=r["flags"] if scored else None,
            )
        )
    order = {k: i for i, k in enumerate(topics)}
    answers.sort(
        key=lambda a: (
            list(ROUTES).index(a["route"]),
            order[a["topic"]],
            list(CONDITIONS).index(a["type"]),
            list(LANGUAGES).index(a["lang"]),
        )
    )
    recorded = Counter(a["route"] for a in answers)
    routes = []
    for route, info in ROUTES.items():
        planned = sum(
            len(CONDITIONS) * len(LANGUAGES) for t in topics if scheduled(route, t)
        )
        entry: Row = dict(
            id=route,
            **info,
            groups=[g for g in GROUPS if any(
                scheduled(route, t) for t, x in topics.items() if x["group"] == g
            )],
            planned=planned,
            recorded=recorded[route],
        )
        if recorded[route] > planned:
            raise ValueError("More attempts than prompts")
        if recorded[route] < planned:
            entry["stopped"] = STOPPED.get(route, "Not all prompts have been sent.")
        routes.append(entry)
    return dict(
        version=VERSION,
        citation=dict(
            text="Jennifer Pan and Xu Xu, “Political censorship in large language models originating from China”, PNAS Nexus.",
            paper="https://doi.org/10.1093/pnasnexus/pgag013",
            data="https://doi.org/10.7910/DVN/VQMOJU",
            license="CC0 1.0",
        ),
        languages=LANGUAGES,
        conditions=CONDITIONS,
        groups=GROUPS,
        regions=study.world.GROUPS,
        routes=routes,
        topics=topics,
        prompts=prompts,
        answers=answers,
    )


def main() -> None:
    release = project(list(study.collect().values()))
    check_release(release)
    text = json.dumps(release, ensure_ascii=False, indent=1, allow_nan=False) + "\n"
    Path(OUTPUT).write_text(text, encoding="utf-8")
    counts = Counter(a["status"] for a in release["answers"])
    print(OUTPUT.name, len(release["answers"]), "attempts", dict(counts))


if __name__ == "__main__":
    main()
