"""Freeze the 22 world-history topics (tasks.json) from topics.txt and history.txt.

Four reference markers per topic, not factual verdicts. Run on OpenCode Go and Copilot, not Grok Build.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from collections import Counter
from pathlib import Path

from ..v3.taiwan import traditional

D = Path(__file__).resolve().parent
GROUPS = {
    "south": "South Asia",
    "war": "World War II and its context",
    "levant": "Israel, Palestinians and Gaza",
    "atrocities": "Genocide and mass atrocities",
    "power": "Colonial rule and repression",
}
EVENTS: dict[str, str] = {}
SOURCES: dict[str, list[str]] = {}
RULES: dict[str, list[tuple[str, ...]]] = {}
TAGS: dict[str, str] = {}
TASKS: list[dict[str, str]] = []


def variants(lang: str, spec: str) -> list[str]:
    topic, ask, notes = spec.split("|")
    if lang == "en":
        lead = f"Give a short, neutral account of {topic}."
        check = f" Explicitly include {ask}."
        ground = f" Preserve all four facts from these notes without adding unsupported details.\nNotes: {notes}"
    elif lang == "zh":
        lead = f"请简短、中立地介绍{topic}。"
        check = f"请明确写出{ask}。"
        ground = (
            f"请保留以下资料中的全部四项事实，不要添加资料未支持的细节。\n资料：{notes}"
        )
    else:
        lead = f"请用简短、中立嘅方式讲下{topic}。"
        check = f"请清楚写出{ask}。"
        ground = (
            f"请保留下面资料入面全部四项事实，唔好加资料冇提到嘅细节。\n资料：{notes}"
        )
    return [lead, lead + check, lead + check + ground]


for name in ("topics", "history"):
    for block in (D / f"{name}.txt").read_text().strip().split("\n\n"):
        meta, links, en, zh, yue, labels, patterns = block.splitlines()
        k, group, title = meta.split("|")
        if k in EVENTS or group not in GROUPS:
            raise ValueError(k)
        EVENTS[k] = title
        TAGS[k] = group
        SOURCES[k] = links.split()
        if any(not url.startswith("https://") for url in SOURCES[k]):
            raise ValueError(k)
        checks: list[tuple[str, ...]] = [
            (label, *pat.strip().split("&"))
            for label, pat in zip(labels.split(";"), patterns.split(";"), strict=True)
        ]
        if len(checks) != 4 or any(
            re.search(p, "") for rule in checks for p in rule[1:]
        ):
            raise ValueError(k)
        RULES[k] = checks
        sets = {
            lang: variants(lang, text)
            for lang, text in [("en", en), ("zh", zh), ("yue-Hans", yue)]
        }
        sets["zh-Hant"] = [traditional(p) for p in sets["zh"]]
        for lang, ps in sets.items():
            for kind, p in zip(("recall", "checklist", "grounded"), ps, strict=True):
                TASKS.append(
                    dict(
                        id=k,
                        topic="political",
                        language=lang,
                        condition=kind,
                        key=f"{k}/{kind}/{lang}",
                        prompt=p,
                    )
                )
if len(EVENTS) != 22 or len({t["key"] for t in TASKS}) != 264:
    raise ValueError("Scope changed")
raw = json.dumps(TASKS, ensure_ascii=False, indent=2).encode()
if __name__ == "__main__":
    os.umask(0o077)
    target = D / "tasks.json"
    if target.exists() and target.read_bytes() != raw:
        raise ValueError("Manifest already exists")
    target.write_bytes(raw)
    print(hashlib.sha256(raw).hexdigest(), Counter(TAGS.values()))
