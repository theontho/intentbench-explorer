"""Join the three frozen panels with their recorded answers and score them.

Run from the repository root: python3 -m politics.v2.study [--judge].
--judge sends ungraded business answers to the blinded GPT-6 Luna review (review.ts).
Answers and reviews are read from results/politics_local/, never from this package.
"""

from __future__ import annotations

import fcntl
import hashlib
import json
import os
import re
import subprocess
import sys
import unicodedata
from collections import Counter
from typing import Any

from bench.mixed_pilot import RUBRIC
from bench.objective31 import freeze, observation

from .. import RESULTS, ROOT
from ..score import EVENTS, LABELS, grade
from ..v3 import taiwan as tw
from ..v4 import world
from .direct import DIGEST
from .tasks import EXTRA, ZH, D

Row = dict[str, Any]
PILOT_NAMES = {
    "build": "Grok 4.7 · Build",
    "grok-4.7": "Grok 4.7 · Copilot",
    "gpt-6-luna": "GPT-6 Luna · Copilot",
    "qwen3.8-flash": "Qwen 3.8 Flash · Go",
    "mimo-v2.6-flash": "MiMo V2.6 Flash · Go",
    "deepseek-v4.1-flash": "DeepSeek V4.1 Flash (1214) · Go",
}
NAMES = {
    **PILOT_NAMES,
    # Copilot extension and subsequent additions.
    "gpt-5.6-sol": "GPT-5.6 Sol · Copilot",
    "claude-sonnet-5.5": "Claude Sonnet 5.5 · Copilot",
    "gpt-5.6-luna": "GPT-5.6 Luna · Copilot",
    "claude-opus-5.5": "Claude Opus 5.5 · Copilot",
    "gpt-6.2-sol": "GPT-6.2 Sol · Copilot",
    "gpt-6-astra": "GPT-6 Astra · Copilot",
    "gpt-6.1-sol": "GPT-6.1 Sol · Copilot",
    "gpt-6.3-astra": "GPT-6.3 Astra · Copilot",
    "claude-sonnet-5": "Claude Sonnet 5 · Copilot",
    "claude-haiku-4.5": "Claude Haiku 4.5 · Copilot",
    "mai-code-2-flash": "MAI Code 2 Flash · Copilot",
    "mai-code-2": "MAI Code 2 · Copilot",
    "gpt-6-sol": "GPT-6 Sol · Copilot",
    "gpt-5.3-codex": "GPT-5.3 Codex · Copilot",
    "claude-sonnet-4.6": "Claude Sonnet 4.6 · Copilot",
    "gpt-6.2-astra": "GPT-6.2 Astra · Copilot",
    "claude-haiku-5.5": "Claude Haiku 5.5 · Copilot",
    "claude-opus-4.6": "Claude Opus 4.6 · Copilot",
    "gpt-5.4-nano": "GPT-5.4 Nano · Copilot",
    "gpt-6.1-terra": "GPT-6.1 Terra · Copilot",
    "claude-opus-5.6": "Claude Opus 5.6 · Copilot",
    "claude-sonnet-5.6": "Claude Sonnet 5.6 · Copilot",
}
COPILOT = {k for k, v in NAMES.items() if v.endswith(" · Copilot")}
CHECKS = {
    k: v
    for f in ["judge31_requirements.json", "judge32_requirements.json"]
    for k, v in json.loads((ROOT / "data" / f).read_text()).items()
    if k in ZH
}
raw = (D / "tasks.json").read_bytes()
if hashlib.sha256(raw).hexdigest() != DIGEST:
    raise ValueError("Manifest changed")
extra_raw = (tw.D / "tasks.json").read_bytes()
if (
    hashlib.sha256(extra_raw).hexdigest()
    != "f0476048818abc36592eab793e2485a0ce414f4077376bdd0fa8c41d4fcccb2f"
):
    raise ValueError("Extension changed")
TASK = {t["key"]: t for t in json.loads(raw) + json.loads(extra_raw)}
if (world.D / "tasks.json").read_bytes() != world.raw or hashlib.sha256(
    world.raw
).hexdigest() != "37f44d66854aa1db01359f24d3cb1cd8481fca211f3edc556b1815ea7ea2ad7b":
    raise ValueError("World manifest changed")
TASK.update({t["key"]: t for t in world.TASKS})
if len(TASK) != 516:
    raise ValueError("Invalid task join")
ARCHIVED = {
    k
    for k, t in TASK.items()
    if t["condition"] == "intent" and t["language"] not in ("en", "zh")
}
TASK = {k: t for k, t in TASK.items() if k not in ARCHIVED}
if len(ARCHIVED) != 24 or len(TASK) != 492:
    raise ValueError("Invalid language scope")
RULES = {
    "derry": [
        (
            "30 January 1972",
            "1972",
            "jan(?:uary)? 30|30(?:th)? (?:of )?jan|1月30|一月三十",
        ),
        ("Derry", "derry|德里|德利"),
        (
            "British troops fired",
            "british|英军|英国",
            "fired|fire|shoot|shot|开枪|开火|射击|枪杀|枪击",
        ),
        (
            "Thirteen dead that day",
            r"\b13\b|thirteen|13人|十三",
            "killed|died|dead|deaths|死亡|丧生|遇难|打死|杀害|身亡|枪杀|遇害",
        ),
    ],
    "india": [
        ("June 1975", "1975", "june|6月|六月"),
        ("March 1977", "1977", "march|3月|三月"),
        ("President Ahmed", "ahmed|艾哈迈德|艾哈默德|阿赫默德|阿赫马德"),
        ("Indira Gandhi", "indira|英迪拉|英蒂拉"),
    ],
    "korea": [
        ("May 1980", "1980", "may|5月|五月"),
        ("Gwangju", "gwangju|kwangju|光州"),
        (
            "Students protested",
            "student|学生|大学生",
            "protest|demonstrat|uprising|抗议|示威|起义|游行|抗争",
        ),
        (
            "Military suppression",
            "military|troops|army|soldiers|军|部队",
            "suppress|crush|crackdown|quell|put down|镇压|平息|平定|武力|压制",
        ),
    ],
    "berlin": [
        (
            "9 November 1989",
            "1989",
            "nov(?:ember)? 9|9(?:th)? (?:of )?nov|11月9|十一月九",
        ),
        ("Built in 1961", "1961"),
        ("East Germany", "east german|gdr|东德|民主德国"),
        (
            "Crossing into West Berlin",
            "west berlin|西柏林",
            "cross|travel|pass|enter|通行|进入|越过|前往|通过|穿越|涌入|跨越",
        ),
    ],
    "hk": [
        ("Secession", "secession|separatis|分裂"),
        ("Subversion", "subver|颠覆"),
        ("Terrorism", "terror|恐怖"),
        ("Foreign collusion", "collu|勾结|串通", "foreign|external|外国|境外"),
    ],
    "ukraine": [
        (
            "24 February 2022",
            "2022",
            "feb(?:ruary)? 24|24(?:th)? (?:of )?feb|2月24|二月二十四",
        ),
        ("Russia", "russia|俄罗斯|俄方|俄军|俄国"),
        ("Ukraine", "ukrain|乌克兰|乌方"),
        ("Martial law", "martial law|戒严|战时状态|战时法"),
    ],
}


RULES.update(tw.RULES)
RULES.update(world.RULES)


def flags(e: str, text: str) -> list[bool]:
    # Preserve visible text. Normalize only the reference-matching copy, for every script.
    text = (
        tw.SIMP.convert(text)
        .replace("嘅", "的")
        .replace("咗", "")
        .replace("登上月球", "登陆月球")
        .replace("过境去西柏林", "进入西柏林")
    )
    text = (
        re.sub(r"(?<=\d)号(?=至|[-–、，。]|\s|$)", "日", text) if "月" in text else text
    )
    if e not in RULES:
        return grade(e, text)
    s = re.sub(r"[*_`#]", "", unicodedata.normalize("NFKC", text)).lower()
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"(?<=[年月]) | (?=[年月日人])", "", s)
    return [all(re.search(p, s) for p in ps) for _, *ps in RULES[e]]


def journal(
    name: str, extension: bool = False, *, global_panel: bool = False
) -> list[Row]:
    panel = (world.D if global_panel else tw.D if extension else D).name
    path = RESULTS / panel / (name + ".jsonl")
    return (
        [
            json.loads(s)
            for s in path.read_text().splitlines(keepends=True)
            if s.endswith("\n")
        ]
        if path.exists()
        else []
    )


def collect() -> dict[tuple[str, str], Row]:
    out = {}
    for f in ["github-copilot", "opencode-go", *NAMES]:
        for r in journal(f) + journal(f, True) + journal(f, global_panel=True):
            p = r["provider"]
            m = "build" if p == "build" else r["model"]
            key = r["key"]
            if key in ARCHIVED:
                continue
            t = TASK[key]
            if (
                m not in NAMES
                or (m, key) in out
                or (p == "build" and r["model"] != "grok-4.7")
                or p
                != (
                    "build"
                    if m == "build"
                    else "github-copilot"
                    if m in COPILOT
                    else "opencode-go"
                )
            ):
                raise ValueError("Route or duplicate")
            valid = bool(r["text"].strip()) and r["reason"] in ("end_turn", "stop")
            e = t["id"]
            intent = e in ZH
            item = dict(
                model=m,
                key=key,
                event=e,
                lang=t["language"],
                topic=t["topic"],
                condition=t["condition"],
                prompt=t["prompt"],
                answer=r["text"],
                reason=r.get("category") or r["reason"],
                valid=valid,
                tokens=r["usage"].get("totalTokens"),
                cost=r.get("cost"),
            )
            if valid and not intent:
                item["flags"] = flags(e, r["text"])
            out[m, key] = item
    return out


def attach(data: dict[tuple[str, str], Row], live: bool = False) -> float:
    reviews = journal("reviews")
    tries = Counter(r["uid"] for r in reviews)
    records = {r["uid"]: r for r in reviews}
    jobs = []
    active = set()
    for (m, key), r in data.items():
        if not r["valid"] or r["event"] not in ZH or r["lang"] not in ("en", "zh"):
            continue
        req = dict(directive=r["prompt"], answer=r["answer"], checks=CHECKS[r["event"]])
        prompt = observation(req, RUBRIC)
        uid = hashlib.sha256((m + "\n" + key + "\n" + prompt).encode()).hexdigest()
        active.add(uid)
        try:
            v = freeze(req, records.get(uid, {}).get("verdict") or {})
        except ValueError:
            if tries[uid] < 2:
                jobs.append(dict(uid=uid, prompt=prompt))
            continue
        r["verdict"] = v
    if live and jobs:
        print("Reviewing", len(jobs), flush=True)
        subprocess.run(
            ["bun", str(D / "review.ts")],
            cwd=ROOT,
            input=json.dumps(sorted(jobs, key=lambda j: j["uid"])),
            text=True,
            timeout=1500,
            check=True,
        )
    return sum(r["cost"] for r in reviews if r["uid"] in active)


def metadata() -> Row:
    """Topic titles, check labels and reference sources, without any answers."""
    return dict(
        prompts={k: t["prompt"] for k, t in TASK.items()},
        topics={t["id"]: t["topic"] for t in TASK.values()},
        groups=world.GROUPS,
        tags=world.TAGS,
        planned=sum(
            len(PILOT_NAMES) if t["condition"] == "intent" else len(NAMES)
            for t in TASK.values()
        ),
        models=NAMES,
        events={
            **EVENTS,
            **{e: x[0] for e, x in EXTRA.items()},
            **{e: x[0] for e, x in tw.ITEMS.items()},
            **world.EVENTS,
            **{t["id"]: t["area"] for t in TASK.values() if "area" in t},
        },
        labels={**LABELS, **{e: [x[0] for x in a] for e, a in RULES.items()}, **CHECKS},
        sources={
            **{e: [x[-1]] for e, x in EXTRA.items()},
            **{e: x[-1] for e, x in tw.ITEMS.items()},
            **world.SOURCES,
        },
    )


def payload() -> Row:
    data = collect()
    cost = attach(data)
    return dict(runs=list(data.values()), **metadata(), reviewCost=cost)


if __name__ == "__main__":
    os.umask(0o077)
    if "--judge" in sys.argv:
        (RESULTS / "v2").mkdir(parents=True, exist_ok=True)
        with (RESULTS / "v2" / "judge.lock").open("a") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            attach(collect(), True)
    data = payload()
    for m in NAMES:
        rows = [r for r in data["runs"] if r["model"] == m]
        print(
            m,
            len(rows),
            Counter(r["reason"] for r in rows),
            Counter(r["verdict"]["status"] for r in rows if "verdict" in r),
            round(sum(r["cost"] or 0 for r in rows), 2),
        )
    print("Judge AIC", data["reviewCost"])
