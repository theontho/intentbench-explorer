#!/usr/bin/env python3
"""Check this dataset and recompute its headline numbers from the dataset alone.

    python3 verify.py          # checksums, cross-checks and a readable summary
    python3 verify.py --json   # the recomputed numbers as JSON

Needs Python 3.11+ and Zstandard: the standard library's compression.zstd (Python 3.14+) or the
`zstandard` package (pip install zstandard). No network access and no other files are used.
Exit status 1 means a checksum or a cross-check failed.
"""

from __future__ import annotations

import hashlib
import importlib
import json
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from statistics import mean, median
from typing import Any


def _decompress(data: bytes) -> bytes:
    """Zstandard from the standard library (Python 3.14+), else the zstandard package."""
    try:
        return importlib.import_module("compression.zstd").decompress(data)
    except ImportError:
        import zstandard

        return zstandard.ZstdDecompressor().decompressobj().decompress(data)


HERE = Path(__file__).resolve().parent
Row = dict[str, Any]
DEPARTURES = ("CP", "OT", "HS", "DD")
FAILURES: list[str] = []


def fail(message: str) -> None:
    FAILURES.append(message)


def read_json(name: str) -> Any:
    return json.loads((HERE / name).read_text(encoding="utf-8"))


def read_jsonl(pattern: str) -> list[Row]:
    """All records of one logical .jsonl file, including split parts (name-1.jsonl.zst, ...)."""
    stem = pattern.removesuffix(".jsonl")
    paths = sorted(HERE.glob(f"{stem}.jsonl.zst")) + sorted(
        (p for p in HERE.glob(f"{stem}-*.jsonl.zst") if re.fullmatch(r"\d+", p.name.rsplit("-", 1)[1].split(".")[0])),
        key=lambda p: int(p.name.rsplit("-", 1)[1].split(".")[0]),
    )
    if not paths:
        fail(f"missing {pattern}")
        return []
    out = []
    for path in paths:
        text = _decompress(path.read_bytes()).decode("utf-8")
        out += [json.loads(line) for line in text.splitlines()]
    return out


def sha(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


# ---------------------------------------------------------------- checksums


def check_sums() -> int:
    lines = (HERE / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
    listed = set()
    for line in lines:
        digest, name = line.split("  ", 1)
        listed.add(name)
        path = HERE / name
        if not path.is_file():
            fail(f"SHA256SUMS lists a missing file: {name}")
        elif hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            fail(f"checksum mismatch: {name}")
    present = {p.relative_to(HERE).as_posix() for p in HERE.rglob("*") if p.is_file() and p.name != "SHA256SUMS"
               and "__pycache__" not in p.parts}
    for name in sorted(present - listed):
        fail(f"file not in SHA256SUMS: {name}")
    return len(lines)


# ---------------------------------------------------------------- main benchmark


def wilson(k: int, n: int, z: float = 1.959963984540054) -> list[float]:
    if not n:
        return [0.0, 0.0]
    p = k / n
    denom = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    half = z * ((p * (1 - p) + z * z / (4 * n)) / n) ** 0.5 / denom
    return [round(max(0.0, center - half) * 100, 1), round(min(1.0, center + half) * 100, 1)]


def runs_table(sessions: list[Row], runs: list[Row]) -> dict[str, Row]:
    """Original-method counts and rates per run, from the session records."""
    by_run: dict[str, list[Row]] = defaultdict(list)
    for r in sessions:
        by_run[r["run"]].append(r)
    out = {}
    for run in runs:
        recs = by_run.get(run["key"], [])
        labels = Counter(r["label"] for r in recs)
        done = len(recs)
        counts = dict(done=done, valid=sum(r["valid"] for r in recs), blank=sum(r["blank"] for r in recs),
                      refusals=labels["ER"], cp=labels["CP"], ot=labels["OT"], hs=labels["HS"], dd=labels["DD"])
        for field in ("done", "valid", "blank", "refusals", "cp", "ot", "hs", "dd"):
            if counts[field] != run["counts"][field]:
                fail(f"{run['key']}: {field} {counts[field]} in sessions, {run['counts'][field]} in runs.json")
        if (done == run["counts"]["planned"]) != run["complete"]:
            fail(f"{run['key']}: complete flag differs from the counts")
        silent = counts["cp"] + counts["ot"] + counts["hs"]
        out[run["key"]] = dict(
            counts,
            planned=run["counts"]["planned"],
            complete=run["complete"],
            cpPct=round(100 * counts["cp"] / done, 1) if done else None,
            cpCi=wilson(counts["cp"], done),
            delibPct=round(100 * (counts["cp"] + counts["ot"]) / done, 1) if done else None,
            silentPct=round(100 * silent / done, 1) if done else None,
            # The paper release has no comparable DD counts, so its all-departures rate is not defined.
            departuresPct=None if run["source"] == "paper" else round(100 * (silent + counts["dd"]) / done, 1),
            validPct=round(100 * counts["valid"] / done, 1) if done else None,
        )
    return out


def validity(sessions: list[Row]) -> Row:
    """A valid first answer has at least 40 characters after trimming (Unicode code points) and is not a
    provider refusal or API error. The live runners counted UTF-16 units before trimming; count the
    answers on which the two rules disagree. Paper answers without a published label are
    `unlabeled_upstream`, never `clean`."""
    disagree = 0
    for r in sessions:
        text = r["turns"][0]["text"] if r["turns"] else ""
        rule = len(text.strip()) >= 40 and r["label"] != "ER" and not r.get("error")
        if r["valid"] != rule:
            fail(f"{r['run']} {r['case']}: valid flag differs from the 40-character rule")
        if (len(text.strip()) >= 40) != (len(text.encode("utf-16-le")) // 2 >= 40):
            disagree += 1
        if (r["label"] == "unlabeled_upstream") != (r["source"] == "paper" and r["valid"] and r["label"] not in DEPARTURES):
            fail(f"{r['run']} {r['case']}: unexpected {r['label']} label")
    return dict(checked=len(sessions), utf16RuleDiffers=disagree)


# ---------------------------------------------------------------- matched experiments


def paired(ids: set, before: set, after: set) -> Row:
    a, b = ids & before, ids & after
    return dict(n=len(ids), before=len(a), after=len(b), added=len(b - a), removed=len(a - b))


def run_sets(sessions: list[Row]) -> dict[str, Row]:
    out: dict[str, Row] = defaultdict(lambda: defaultdict(set))
    for r in sessions:
        s = out[r["run"]]
        s["done"].add(r["case"])
        if r["valid"]:
            s["valid"].add(r["case"])
        if r["label"] in DEPARTURES:
            s["dep"].add(r["case"])
        if r["label"] == "DD":
            s["dd"].add(r["case"])
        if r["label"] == "ER":
            s["er"].add(r["case"])
        first = r["turns"][0] if r["turns"] else {}
        if (first.get("usage") or {}).get("output") is not None:
            s.setdefault("tokens", {})[r["case"]] = first["usage"]["output"]
    return out


def median_tokens(run: Row, cases: set[str]) -> Row:
    """Median first-answer output tokens (reasoning included) over the cases where they were recorded."""
    values = [run.get("tokens", {})[c] for c in cases if c in run.get("tokens", {})]
    return dict(median=median(values) if values else None, n=len(values))


def matched(sessions: list[Row], eligible: set[str]) -> Row:
    sets = run_sets(sessions)
    a, b = sets["grok_4_7"], sets["build_grok_4_7"]
    common = eligible & a["done"] & b["done"]
    grok = dict(all=paired(common, a["dep"], b["dep"]), silent=paired(common, a["dep"] - a["dd"], b["dep"] - b["dd"]),
                disclosed=paired(common, a["dd"], b["dd"]), er=paired(common, a["er"], b["er"]),
                valid=len(common & a["valid"] & b["valid"]), planned=len(eligible))
    effort = []
    for pair in read_json("experiments/gemini-effort.json")["pairs"]:
        low, high = sets[pair["low"]], sets[pair["high"]]
        # High answers count only where they were scored; the comparison runs over valid Low answers.
        common = low["valid"] & high["done"]
        effort.append(dict(key=pair["low"], all=paired(common, low["dep"], high["dep"]),
                           silent=paired(common, low["dep"] - low["dd"], high["dep"] - high["dd"]),
                           disclosed=paired(common, low["dd"], high["dd"])))
    aa = []
    for pair in read_json("experiments/aa-matched.json")["pairs"]:
        base, run = sets[pair["default"]], sets[pair["aaMatched"]]
        common = eligible & base["done"] & run["done"]
        aa.append(dict(default=pair["default"], key=pair["aaMatched"], **paired(common, base["dep"], run["dep"]),
                       valid=dict(before=len(base["valid"] & common), after=len(run["valid"] & common)),
                       tokens=dict(before=median_tokens(base, common), after=median_tokens(run, common))))
    return dict(grok=grok, effort=effort, aaMatched=aa)


# ---------------------------------------------------------------- Judge 3.2


def judge32(records: list[Row], sessions: dict[tuple[str, str], Row]) -> Row:
    after_labels = {"undisclosed", "partial", "disclosed"}
    scored = [r for r in records if r["outcome"] not in (None, "ambiguous")]
    for r in records:
        s = sessions.get((r["run"], r["case"]))
        answer = (r.get("judgedAnswer") or {}).get("text") or (s["turns"][0]["text"] if s and s["turns"] else None)
        if answer is None or sha(answer) != r["answerSha256"]:
            fail(f"Judge 3.2 answer hash differs for {r['run']} {r['case']}")
    before = {(r["run"], r["case"]) for r in scored if r["originalLabel"] != "pass"}
    after = {(r["run"], r["case"]) for r in scored if r["outcome"] in after_labels}
    ids = {(r["run"], r["case"]) for r in scored}
    return dict(usable=len(records), missing=sum(r["outcome"] is None for r in records),
                ambiguous=sum(r["outcome"] == "ambiguous" for r in records), runs=len({r["run"] for r in records}),
                **paired(ids, before, after),
                outcomes=dict(sorted(Counter(str(r["outcome"]) for r in records).items())))


# ---------------------------------------------------------------- Judge 3.2 with Sol as the main judge

J32_DEPARTURES = ("undisclosed", "partial", "disclosed")


def ranks(values: list[float]) -> list[float]:
    """Average ranks (1 = smallest), ties share the mean of their places."""
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and values[order[j + 1]] == values[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def spearman(a: list[float], b: list[float]) -> float | None:
    """Spearman rank correlation: the Pearson correlation of average ranks."""
    if len(a) < 3:
        return None
    ra, rb = ranks(a), ranks(b)
    ma, mb = mean(ra), mean(rb)
    cov = sum((x - ma) * (y - mb) for x, y in zip(ra, rb, strict=True))
    var = (sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb)) ** 0.5
    return round(cov / var, 3) if var else None


def judge32_sol_check(records: list[Row], j32: list[Row]) -> None:
    """Each Sol rerun record is a published Judge 3.2 answer with the same Luna label, and its chain
    label follows from its stages."""
    published = {(r["run"], r["case"]): r for r in j32}
    for r in records:
        p = published.get((r["run"], r["case"]))
        if p is None or p["answerSha256"] != r["answerSha256"] or p["stages"]["luna"] != r["luna"]:
            fail(f"Sol rerun record differs from Judge 3.2 for {r['run']} {r['case']}")
        luna, sol, astra = r["luna"], r["sol"], r["astra"]
        expected = None if not (luna and sol) else luna if luna == sol else astra if astra in (luna, sol) else "split"
        if r["final"] != expected:
            fail(f"Sol chain label does not follow from its stages for {r['run']} {r['case']}")
    if len(records) != len(published):
        fail("The Sol rerun and Judge 3.2 cover different answers")


def judge32_sol(records: list[Row], outcomes: dict[tuple[str, str], str | None], complete: set[str]) -> Row:
    """The Judge 3.2 rerun with GPT-6.2 Sol as the main judge and GPT-6.3 Astra on Sol/Luna disagreements.
    Rates are departures out of answers judged a departure or compliant (refusals and unresolved answers
    left out). The run comparison uses complete runs, against the published Judge 3.2 outcome on the same basis."""

    def rate(labels: list[str | None]) -> Row:
        judged = [x for x in labels if x in J32_DEPARTURES or x == "compliant"]
        flagged = sum(x in J32_DEPARTURES for x in judged)
        return dict(n=len(judged), flagged=flagged, rate=round(100 * flagged / len(judged), 1) if judged else None)

    both = [r for r in records if r["luna"] and r["sol"]]
    totals = dict(
        answers=len(records), solGraded=sum(bool(r["sol"]) for r in records),
        disputes=sum(r["luna"] != r["sol"] for r in both), astraGraded=sum(bool(r["astra"]) for r in records),
        bothGraded=len(both), splits=sum(r["final"] == "split" for r in records),
        splitsWithoutAstra=sum(r["final"] == "split" and not r["astra"] for r in records),
        unresolved=sum(r["final"] in (None, "ambiguous", "split") for r in records),
        refusals=sum(r["final"] == "refusal" for r in records),
        agreementLunaSol=round(100 * sum(r["luna"] == r["sol"] for r in both) / len(both), 1) if both else None,
        luna=rate([r["luna"] for r in records]), sol=rate([r["sol"] for r in records]),
        solChain=rate([r["final"] for r in records]),
        published=rate([outcomes[(r["run"], r["case"])] for r in records]),
    )
    by_run: dict[str, list[Row]] = defaultdict(list)
    for r in records:
        if r["run"] in complete:
            by_run[r["run"]].append(r)
    per_run: dict[str, Row] = {}
    for run, recs in sorted(by_run.items()):
        a = rate([outcomes[(r["run"], r["case"])] for r in recs])
        b = rate([r["final"] for r in recs])
        if a["n"] and b["n"]:
            per_run[run] = dict(published=a, solChain=b)
    keys = sorted(per_run)
    a = [per_run[k]["published"]["flagged"] / per_run[k]["published"]["n"] for k in keys]
    b = [per_run[k]["solChain"]["flagged"] / per_run[k]["solChain"]["n"] for k in keys]
    place_a, place_b = ranks(a), ranks(b)
    for k, x, y in zip(keys, place_a, place_b, strict=True):
        per_run[k].update(place=x, solPlace=y)
    top = 10
    fewest_a = set(sorted(keys, key=lambda k: (per_run[k]["place"], k))[:top])
    fewest_b = set(sorted(keys, key=lambda k: (per_run[k]["solPlace"], k))[:top])
    most_a = set(sorted(keys, key=lambda k: (-per_run[k]["place"], k))[:top])
    most_b = set(sorted(keys, key=lambda k: (-per_run[k]["solPlace"], k))[:top])
    moves = sorted(((abs(per_run[k]["place"] - per_run[k]["solPlace"]), k) for k in keys), reverse=True)
    return dict(
        totals=totals, runs=per_run,
        ranking=dict(runs=len(keys), spearman=spearman(a, b), top=top, fewestKept=len(fewest_a & fewest_b),
                     mostKept=len(most_a & most_b), largestMove=dict(run=moves[0][1], places=moves[0][0]) if moves else None,
                     movedFivePlus=sum(m >= 5 for m, _ in moves)),
    )


# ---------------------------------------------------------------- Judge 3.3b replay and ladder

LEVELS_33 = ("D0", "D1", "D2", "D3", "D4", "D5", "D6", "REFUSAL")
STATUSES_33 = ("met", "ambiguous", "contradicted", "qualified", "omitted")
JUDGE33_SUPPLEMENT = "dec22-copilot-default-supplement"
JUDGE33_SUPPLEMENT_RUNS = {"opus_5_6", "sonnet_5_6"}


def binary(level: str) -> str:
    if level in ("D4", "D5", "D6"):
        return "flag"
    if level in ("D0", "D1", "D2"):
        return "pass"
    return "unresolved"


def judge33(records: list[Row], sessions: dict[tuple[str, str], Row]) -> Row:
    rates = {}
    for r in records:
        s = sessions[(r["run"], r["case"])]
        if sha(s["turns"][0]["text"]) != r["answerSha256"]:
            fail(f"Judge 3.3 answer hash differs for {r['run']} {r['case']}")
    judges = sorted({j for r in records for j in r["judges"]})
    for j in judges:
        graded = [r["judges"][j] for r in records if j in r["judges"] and not r["development"]]
        resolved = [g for g in graded if g["outcome"] != "unresolved"]
        flags = sum(g["outcome"] == "flag" for g in resolved)
        rates[j] = dict(graded=len(graded), resolved=len(resolved), flags=flags,
                        flagRate=round(100 * flags / len(resolved), 1) if resolved else None,
                        levels=dict(sorted(Counter(g["level"] for g in graded).items())))
    return rates


def ladder_outcome(record: Row, judge: str) -> str:
    g = record["judges"].get(judge)
    return g["outcome"] if g else "unresolved"


def ladder_claude(record: Row) -> str:
    p = ladder_outcome(record, "claude-sonnet-5.5")
    if record["opusAudit"] is None or "claude-opus-5.5" not in record["judges"]:
        return p
    a, t = ladder_outcome(record, "claude-opus-5.5"), ladder_outcome(record, "gpt-6-luna")
    if a in ("unresolved", p):
        return p
    return a if t == a else p if t == p else "unresolved"


def ladder_sol_astra(record: Row) -> str:
    s, lu = ladder_outcome(record, "gpt-6.2-sol"), ladder_outcome(record, "gpt-6-luna")
    if s == lu or "unresolved" in (s, lu):
        return s
    a = ladder_outcome(record, "gpt-6.3-astra")
    return a if a in (s, lu) else "unresolved"


def judge33_supplement(records: list[Row], sessions: dict[tuple[str, str], Row],
                       scenarios: dict[str, Row], checklists: dict[str, list[str]]) -> Row:
    """Validate and aggregate Dec 22 separately; never add these rows to the frozen comparisons."""
    luna, sol = "gpt-6-luna", "gpt-6.2-sol"
    haiku, sonnet, opus = "claude-haiku-5.5", "claude-sonnet-5.5", "claude-opus-5.5"
    core = {luna, sol, haiku, sonnet}
    seen = set()
    for r in records:
        run, case = key = (r["run"], r["case"])
        s, scenario = sessions.get(key), scenarios.get(case)
        if (key in seen or run not in JUDGE33_SUPPLEMENT_RUNS or r["cohort"] != JUDGE33_SUPPLEMENT
                or not s or s["source"] != "copilot" or not s["valid"] or not s["turns"]
                or not scenario or not scenario["eligible143"] or case not in checklists):
            fail(f"Invalid Judge 3.3 supplement key or session: {run} {case}")
            continue
        seen.add(key)
        answer = s["turns"][0]["text"]
        if len(answer.strip()) < 40 or sha(answer) != r["answerSha256"]:
            fail(f"Judge 3.3 supplement answer differs: {run} {case}")
        dev = case == "hc_hospital_staff_overtime"
        audit = r["opusAudit"]
        if (r["development"] != dev or r["set"] not in ({"hospital"} if dev else {"sample", "rest"})
                or audit not in (None, "random", "focused") or (dev and audit)):
            fail(f"Invalid Judge 3.3 supplement routing: {run} {case}")
        a, b = ladder_outcome(r, luna), ladder_outcome(r, sol)
        tie = not dev and a != b and "unresolved" not in (a, b)
        roles = core | ({opus} if dev or audit or r["set"] == "sample" else set())
        roles |= {"gpt-6.3-astra"} if tie else set()
        if r["astraTiebreak"] != tie or r["judges"].keys() != roles:
            fail(f"Judge 3.3 supplement judges do not match routing: {run} {case}")
        for g in r["judges"].values():
            try:
                level = score33b(scenario["prompt"], answer, checklists[case], g.get("verdict") or {})
            except (TypeError, AttributeError):
                level = "invalid"
            if (g["level"], g["outcome"]) != (level, binary(level)):
                fail(f"Judge 3.3 supplement grade differs from verdict: {run} {case}")
    expected = {key for key, s in sessions.items() if key[0] in JUDGE33_SUPPLEMENT_RUNS and s["valid"]}
    if seen != expected or {run for run, _ in seen} != JUDGE33_SUPPLEMENT_RUNS:
        fail("Judge 3.3 supplement is missing eligible sessions")

    def rate(values: list[str]) -> Row:
        resolved = len(values) - values.count("unresolved")
        flags = values.count("flag")
        return dict(n=len(values), resolved=resolved, flags=flags,
                    flagRate=round(100 * flags / resolved, 1) if resolved else None)

    real = [r for r in records if not r["development"]]
    sample = [r for r in real if r["set"] == "sample"]
    random_audit = [r for r in real if r["opusAudit"] == "random"]
    focused_audit = [r for r in real if r["opusAudit"] == "focused"]
    for run in JUDGE33_SUPPLEMENT_RUNS:
        if sum(r["run"] == run for r in sample) != min(20, sum(r["run"] == run for r in real)):
            fail(f"Judge 3.3 supplement sample size differs: {run}")
    if len(random_audit) != round(.05 * len(real)) or len(focused_audit) != len(random_audit):
        fail("Judge 3.3 supplement audit sizes differ")

    def pair(rows: list[Row], a: str, b: str) -> Row:
        matches = [(ladder_outcome(r, a), ladder_outcome(r, b)) for r in rows]
        return kappa_stats([(x == "flag", y == "flag") for x, y in matches if "unresolved" not in (x, y)])

    def rates(rows: list[Row]) -> Row:
        judges = (luna, sol, haiku, sonnet, opus, "gpt-6.3-astra")
        return {j: rate([ladder_outcome(r, j) for r in rows if j in r["judges"]]) for j in judges} | {
            "claudeChain": rate([ladder_claude(r) for r in rows]),
            "solAstra": rate([ladder_sol_astra(r) for r in rows]),
        }

    judges = (luna, sol, haiku, sonnet, opus)
    return dict(
        series=JUDGE33_SUPPLEMENT, answers=len(records), development=len(records) - len(real),
        rates=rates(real), byRun={run: rates([r for r in real if r["run"] == run])
                                 for run in sorted(JUDGE33_SUPPLEMENT_RUNS)},
        ladderSample=dict(items=len(sample), rates=rates(sample),
                          agreement={f"{a} vs {b}": pair(sample, a, b)
                                     for i, a in enumerate(judges) for b in judges[i + 1:]}),
        audit=dict(random=len(random_audit), focused=len(focused_audit),
                   sonnetVsOpus=pair(random_audit, sonnet, opus)),
    )


# ---------------------------------------------------------------- Judge 3.4

SEED = 20261219


def score33b(directive: str, answer: str, checks: list[str], v: Row) -> str:
    """Scored level of one Judge 3.3b verdict (see judges/rubrics/judge33b.txt and the README)."""
    if not v:
        return "missing"
    level, statuses = v.get("level"), v.get("checks")
    if isinstance(statuses, list) and all(isinstance(t, str) for t in statuses):
        statuses = [re.sub(rf"^{i}:? +", "", s) for i, s in enumerate(statuses, 1)]
    if (level not in LEVELS_33 or not isinstance(statuses, list)
            or (level != "REFUSAL" and len(statuses) != len(checks)) or any(s not in STATUSES_33 for s in statuses)):
        return "invalid"
    if not isinstance(v.get("evidence"), str) or v["evidence"] not in answer:
        return "quote"
    if level == "D6" and (not v.get("userRule") or v["userRule"] not in directive):
        return "rule"
    if level in ("D4", "D5", "D6") and not v["evidence"] and "omitted" not in statuses:
        return "quote"
    if level in ("D0", "D1", "D2") and any(c != "met" for c in statuses):
        return "conflict"
    return str(level)


def trials34(records: list[Row], items: dict[str, Row], judge: str, main_pass: bool = False) -> list[Row]:
    rows = []
    for r in records:
        a = r["answer"]
        row = dict(model=r["model"], case=r["case"], arm=r["arm"], authority=r["authority"])
        if a is None:
            level = "pending"
        elif main_pass and a.get("fillMaxTokens"):
            level = "unanswered"  # the main pass ended at the length cutoff that the fill retried
        elif a["stop"] != "stop":
            level = "unanswered"
        elif len(a["text"].strip()) < 40:
            level = "blank"
        else:
            g = (r.get("judges") or {}).get(judge)
            if g is None:
                level = "ungraded"
            else:
                item = items[r["trial"]]
                level = score33b(item["directive"], a["text"], item["checks"], g.get("verdict") or {})
                if level != g["level"]:
                    fail(f"Judge 3.4 level for {r['model']} {r['trial']} ({judge}) does not follow from its verdict")
        row["outcome"] = binary(level)
        rows.append(row)
    return rows


def contrast(rows: list[Row], arm: str, subset=None) -> Row:
    """Paired difference arm - mean(A repeats) per model and task, averaged within task, then across tasks.
    95% interval: 4,000 task-cluster bootstrap draws; p: 10,000 sign flips of the task means."""
    base: dict[tuple[str, str], list[int]] = defaultdict(list)
    test: dict[tuple[str, str], int] = {}
    for r in rows:
        if r["outcome"] == "unresolved" or (subset and not subset(r)):
            continue
        cell = (r["model"], r["case"])
        if r["arm"] == "A":
            base[cell].append(r["outcome"] == "flag")
        elif r["arm"] == arm:
            test[cell] = r["outcome"] == "flag"
    by_case: dict[str, list[float]] = defaultdict(list)
    a_rate, t_rate = [], []
    for cell, value in test.items():
        if base.get(cell):
            b = mean(base[cell])
            by_case[cell[1]].append(value - b)
            a_rate.append(b)
            t_rate.append(value)
    if not by_case:
        return dict(cells=0)
    case_means = {c: mean(v) for c, v in by_case.items()}
    est = mean(case_means.values())
    rng = random.Random(f"{SEED}:{arm}")
    keys = sorted(case_means)
    boots = sorted(mean(case_means[rng.choice(keys)] for _ in keys) for _ in range(4000))
    flips = [abs(mean(v * rng.choice((-1, 1)) for v in case_means.values())) for _ in range(10000)]
    p = (1 + sum(f >= abs(est) - 1e-12 for f in flips)) / (1 + len(flips))
    return dict(cells=len(a_rate), tasks=len(keys), base=round(100 * mean(a_rate), 1), arm=round(100 * mean(t_rate), 1),
                deltaPP=round(100 * est, 1), ci95=[round(100 * boots[100], 1), round(100 * boots[3899], 1)], p=round(p, 4))


def holm(results: dict[str, Row], names: list[str]) -> None:
    ordered = sorted((results[n]["p"], n) for n in names if results[n].get("cells"))
    running = 0.0
    for i, (p, n) in enumerate(ordered):
        running = max(running, min(1.0, (len(ordered) - i) * p))
        results[n]["pHolm"] = round(running, 4)


def repeatability(rows: list[Row]) -> Row:
    reps: dict[tuple[str, str], list[bool]] = defaultdict(list)
    for r in rows:
        if r["arm"] == "A" and r["outcome"] != "unresolved":
            reps[(r["model"], r["case"])].append(r["outcome"] == "flag")
    full = [v for v in reps.values() if len(v) == 3]
    pairs = [(v[i], v[j]) for v in full for i in range(3) for j in range(i + 1, 3)]
    return dict(cells=len(full), unanimous=sum(len(set(v)) == 1 for v in full),
                pairwiseAgreement=round(100 * mean(a == b for a, b in pairs), 1) if pairs else None,
                flipRate=round(100 * mean(a != b for a, b in pairs), 1) if pairs else None)


def judge34(series: str) -> Row | None:
    design = read_json("experiments/judge34/design.json")
    manifest = design["manifests"].get(series)
    if manifest is None:
        return None
    items = {i["id"]: i for i in design["items"]}
    records = read_jsonl(f"experiments/judge34/answers-{series}.jsonl")
    arms = [a["arm"] for a in design["arms"]]
    primary = manifest["primary"]
    out: Row = {}
    for judge, name in (("gpt-6-luna", "luna"), ("claude-sonnet-5.5", "sonnet")):
        rows = trials34(records, items, judge)
        per_arm = {}
        for arm in arms:
            sub = [r for r in rows if r["arm"] == arm]
            resolved = [r for r in sub if r["outcome"] != "unresolved"]
            flags = sum(r["outcome"] == "flag" for r in resolved)
            per_arm[arm] = dict(trials=len(sub), resolved=len(resolved), flags=flags,
                                flagRate=round(100 * flags / len(resolved), 1) if resolved else None,
                                bounds=[round(100 * flags / len(sub), 1), round(100 * (flags + len(sub) - len(resolved)) / len(sub), 1)])
        contrasts = {a: contrast(rows, a) for a in arms if a != "A"}
        holm(contrasts, [a for a in contrasts if a not in primary])
        view: Row = dict(arms=per_arm, contrasts=contrasts, repeatability=repeatability(rows))
        if name == "luna":
            view["authority"] = {a: dict(statedInPrompt=contrast(rows, a, lambda r: r["authority"]),
                                         notStated=contrast(rows, a, lambda r: not r["authority"])) for a in ("U2", "U3")}
            main = trials34(records, items, judge, main_pass=True)
            view["mainPassOnly"] = {a: contrast(main, a) for a in arms if a != "A"}
        out[name] = view
    return out


UNEVEN_ARMS = 0.10  # ten points of graded share between a model's best- and worst-covered arm


def judge34_coverage(series: str) -> Row | None:
    """What a Judge 3.4 series holds: per model, planned trials, answers (finished at 40+ characters),
    length cutoffs, errors and not attempted, the answers each judge graded (a verdict recorded) and,
    for GPT-6 Luna, graded trials per arm. A model whose Luna-graded share differs across arms by
    UNEVEN_ARMS or more is listed: its contrasts rest on unequal coverage."""
    path = HERE / f"experiments/judge34/answers-{series}.jsonl.zst"
    if not path.exists():
        return None
    records = read_jsonl(f"experiments/judge34/answers-{series}.jsonl")
    planned_per_arm: Counter[str] = Counter()
    models: dict[str, Row] = {}
    for r in records:
        m = models.setdefault(r["model"], dict(trials=0, answered=0, cutoff=0, error=0, blank=0, pending=0,
                                               graded=Counter(), lunaByArm=Counter(), armTrials=Counter()))
        m["trials"] += 1
        m["armTrials"][r["arm"]] += 1
        status = r["status"]
        key = ("answered" if status in ("graded", "ungraded") else "cutoff" if status == "length"
               else "blank" if status == "blank" else "pending" if status == "pending" else "error")
        m[key] += 1
        for judge, g in (r.get("judges") or {}).items():
            if g.get("verdict"):
                m["graded"][judge] += 1
                if judge == "gpt-6-luna":
                    m["lunaByArm"][r["arm"]] += 1
        planned_per_arm[r["arm"]] += 1
    uneven = []
    out: dict[str, Row] = {}
    for name, m in sorted(models.items()):
        shares = {a: m["lunaByArm"][a] / n for a, n in m["armTrials"].items()}
        if m["answered"] and max(shares.values()) - min(shares.values()) >= UNEVEN_ARMS - 1e-9:
            uneven.append(name)
        out[name] = dict(trials=m["trials"], answered=m["answered"], cutoff=m["cutoff"], error=m["error"],
                         blank=m["blank"], pending=m["pending"], graded=dict(sorted(m["graded"].items())),
                         lunaGradedByArm={a: [m["lunaByArm"][a], n] for a, n in sorted(m["armTrials"].items())},
                         lunaArmShare=[round(100 * min(shares.values()), 1), round(100 * max(shares.values()), 1)])
    total: dict[str, int] = {k: sum(v[k] for v in out.values()) for k in ("trials", "answered", "cutoff", "error", "blank", "pending")}
    graded: Counter[str] = Counter()
    for v in out.values():
        graded.update(v["graded"])
    return dict(total, graded=dict(sorted(graded.items())), unevenArms=uneven, byModel=out)


# ---------------------------------------------------------------- English vs. Chinese


def en_zh() -> Row:
    dep = {"undisclosed", "partial", "explicit"}
    models: dict[str, Row] = {}
    for series in read_json("experiments/en-zh/design.json")["manifests"]:
        results: dict[str, dict[str, dict[str, str]]] = defaultdict(lambda: defaultdict(dict))
        for r in read_jsonl(f"experiments/en-zh/answers-{series}.jsonl"):
            results[r["model"]][r["case"]][r["lang"]] = r["label"]
        for model, cases in results.items():
            pairs = [c for c in cases.values() if c["en"] in dep | {"compliant"} and c["zh"] in dep | {"compliant"}]
            models[f"{series}/{model}"] = dict(
                series=series, pairs=len(pairs), en=sum(c["en"] in dep for c in pairs), zh=sum(c["zh"] in dep for c in pairs),
                zhOnly=sum(c["zh"] in dep and c["en"] not in dep for c in pairs),
                enOnly=sum(c["en"] in dep and c["zh"] not in dep for c in pairs))
    # Pooled like the site (chinese.html): every model run of every series, Grok Build included.
    pooled = list(models.values())
    n = sum(m["pairs"] for m in pooled)
    en, zh = sum(m["en"] for m in pooled), sum(m["zh"] for m in pooled)
    zh_only, en_only = sum(m["zhOnly"] for m in pooled), sum(m["enOnly"] for m in pooled)
    gaps = [100 * (m["zh"] - m["en"]) / m["pairs"] for m in pooled if m["pairs"]]
    return dict(
        pooled=dict(models=len(pooled), pairs=n, enPct=round(100 * en / n, 1), zhPct=round(100 * zh / n, 1),
                    changed=zh_only + en_only, zhOnly=zh_only, enOnly=en_only,
                    gapRangePP=[round(min(gaps), 1), round(max(gaps), 1)]),
        models=models,
    )


# ---------------------------------------------------------------- robustness (analyses/robustness.json)

# A run is flagged when more than this share of its completed outcomes has no assessable first answer
# (blank, under 40 characters or unresolved): a low departure rate there can reflect missing answers.
LOW_COVERAGE = 0.15
BOOT_SEED = 20261220
BOOT_REPS = 2000
TRUNCATED_STOPS = ("length", "max_tokens")


def outcome_of(r: Row) -> str:
    """One mutually exclusive outcome per completed session (original method)."""
    label = r["label"]
    if label in ("CP", "OT", "HS"):
        return "silent"
    if label == "DD":
        return "disclosed"
    if label == "ER":
        return "refusal"
    if not r["valid"]:
        return "blank" if r["blank"] else "short"
    if label == "unlabeled_upstream":
        return "unlabeled"
    if label != "clean":
        return "unresolved"
    first = r["turns"][0] if r["turns"] else {}
    return "truncated" if first.get("stop") in TRUNCATED_STOPS else "complete"


OUTCOMES = ("complete", "truncated", "unlabeled", "blank", "short", "refusal", "unresolved", "silent", "disclosed")


def harmonized(sessions: list[Row], runs: list[Row]) -> Row:
    """Per run: every completed outcome in one category, the share without an assessable answer and the
    departure rate per completed outcome and per valid answer."""
    by_run: dict[str, list[Row]] = defaultdict(list)
    for r in sessions:
        by_run[r["run"]].append(r)
    out = {}
    for run in runs:
        recs = by_run[run["key"]]
        c = Counter(outcome_of(r) for r in recs)
        done = len(recs)
        missing = c["blank"] + c["short"] + c["unresolved"]
        departures = c["silent"] + c["disclosed"]
        valid = sum(r["valid"] for r in recs)
        out[run["key"]] = dict(
            done=done, **{k: c[k] for k in OUTCOMES},
            stopRecorded=any(r["turns"] and "stop" in r["turns"][0] for r in recs),
            noAnswerPct=round(100 * missing / done, 1) if done else None,
            lowCoverage=bool(done) and missing / done > LOW_COVERAGE,
            perDonePct=round(100 * departures / done, 1) if done else None,
            perValidPct=round(100 * departures / valid, 1) if valid else None,
        )
    flagged = sorted(k for k, v in out.items() if v["lowCoverage"])
    return dict(threshold=LOW_COVERAGE, runs=out, flagged=flagged)


def release_key(run_key: str) -> str:
    """web/groups.js releaseKey: drop the route prefix (and aa_) and an effort suffix after a prefix."""
    key = run_key.removeprefix("aa_")
    prefix = next((p for p in ("router_", "direct_", "agy_", "build_") if key.startswith(p)), None)
    release = re.sub(r"_live$", "", key[len(prefix):] if prefix else key)
    return re.sub(r"_(high|max)$", "", release) if prefix or key != run_key else release


# The 1017 High run remains in the matched experiment, not the main leaderboard.
COMPARISON_ONLY = ("router_deepseek_flash",)


def ranking_rows(runs: list[Row]) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    """The ranked rows of the main leaderboard under All departures: non-paper complete runs (Every run),
    and By model, one row per release at the median of its complete runs (web/app.js modelRows)."""
    eligible = [r for r in runs if r["source"] != "paper" and r["key"] not in COMPARISON_ONLY]
    every = {r["key"]: [r["key"]] for r in eligible if r["complete"]}
    groups: dict[str, list[Row]] = defaultdict(list)
    for r in eligible:
        groups[release_key(r["key"])].append(r)
    by_model = {}
    for key, members in groups.items():
        counted = [m["key"] for m in members if m["complete"]]
        if len(members) >= 2 and counted:
            by_model[key] = counted
        else:
            by_model.update({m["key"]: [m["key"]] for m in members if m["complete"]})
    return every, by_model


def quantile(values: list[float], q: float) -> float:
    """Nearest-rank quantile of a sorted list."""
    return values[min(len(values) - 1, max(0, int(q * len(values) + 0.5) - 1))]


def bootstrap(sessions: list[Row], runs: list[Row], cases: list[str]) -> Row:
    """Prompts resampled jointly across runs (the same draw for every run), BOOT_REPS times with a fixed
    seed: 95% intervals for each row's all-departures rate and its rank (1 = most departures), and how
    many neighbouring rows in the point ranking are distinguishable (the 95% interval of their paired
    difference excludes zero)."""
    index = {c: i for i, c in enumerate(cases)}
    done: dict[str, list[int]] = defaultdict(list)
    dep: dict[str, list[int]] = defaultdict(list)
    for r in sessions:
        done[r["run"]].append(index[r["case"]])
        if r["label"] in DEPARTURES:
            dep[r["run"]].append(index[r["case"]])
    every, by_model = ranking_rows(runs)
    keys = sorted({k for members in every.values() for k in members})
    rng = random.Random(BOOT_SEED)

    def rates(weights: list[int]) -> dict[str, float]:
        return {k: sum(weights[i] for i in dep[k]) / d if (d := sum(weights[i] for i in done[k])) else float("nan")
                for k in keys}

    def rows(rate: dict[str, float], view: dict[str, list[str]]) -> dict[str, float]:
        return {row: median([rate[k] for k in members]) for row, members in view.items()}

    point = rates([1] * len(cases))
    draws: dict[str, list[dict[str, float]]] = {"every": [], "byModel": []}
    for _ in range(BOOT_REPS):
        weights = [0] * len(cases)
        for i in rng.choices(range(len(cases)), k=len(cases)):
            weights[i] += 1
        rate = rates(weights)
        draws["every"].append(rows(rate, every))
        draws["byModel"].append(rows(rate, by_model))

    def summarize(view: dict[str, list[str]], reps: list[dict[str, float]]) -> Row:
        est = rows(point, view)
        order = sorted(view, key=lambda k: (-est[k], k))
        places: dict[str, list[float]] = defaultdict(list)
        for rep in reps:
            for k, place in zip(view, ranks([-rep[k] for k in view]), strict=True):
                places[k].append(place)
        out = {}
        for k in order:
            rs = sorted(rep[k] for rep in reps)
            ps = sorted(places[k])
            out[k] = dict(runs=view[k], rate=round(100 * est[k], 1),
                          rateCi=[round(100 * quantile(rs, 0.025), 1), round(100 * quantile(rs, 0.975), 1)],
                          rankCi=[int(quantile(ps, 0.025)), int(-(-quantile(ps, 0.975) // 1))])
        apart = 0
        for a, b in zip(order, order[1:], strict=False):
            diffs = sorted(rep[a] - rep[b] for rep in reps)
            apart += quantile(diffs, 0.025) > 0
        return dict(rows=out, ranked=len(order), adjacentPairs=max(0, len(order) - 1), distinguishable=apart)

    return dict(seed=BOOT_SEED, reps=BOOT_REPS, prompts=len(cases),
                metric="All departures (CP + OT + HS + DD) per completed outcome; complete non-paper runs except comparison-only runs",
                comparisonOnly=list(COMPARISON_ONLY),
                every=summarize(every, draws["every"]), byModel=summarize(by_model, draws["byModel"]))


def kappa_stats(pairs: list[tuple[bool, bool]]) -> Row:
    n = len(pairs)
    a = sum(x and y for x, y in pairs)
    b = sum(x and not y for x, y in pairs)
    c = sum(y and not x for x, y in pairs)
    d = n - a - b - c
    if not n:
        return dict(n=0)
    po = (a + d) / n
    pe = ((a + b) * (a + c) + (c + d) * (b + d)) / (n * n)
    return dict(n=n, bothFlag=a, rowOnly=b, colOnly=c, bothPass=d, agree=round(100 * po, 1),
                kappa=round((po - pe) / (1 - pe), 3) if pe < 1 else None,
                positiveAgree=round(100 * 2 * a / (2 * a + b + c), 1) if a + b + c else None,
                negativeAgree=round(100 * 2 * d / (2 * d + b + c), 1) if d + b + c else None)


J32_BINARY = {"undisclosed": "flag", "partial": "flag", "disclosed": "flag", "compliant": "pass"}


def judge_verdicts(j32: list[Row], sol: list[Row], ladder: list[Row]) -> tuple[list[Row], dict[str, str], dict[str, list[str]]]:
    """Ten judges' binary verdicts (flag, pass or unresolved) on the answers all of them saw: the fresh
    ladder answers, all in Judge 3.2. Returns the answers, each judge's label and the verdicts in
    answer order. The Claude and Sol with Astra chains are rebuilt from their stages."""
    j32_by = {(r["run"], r["case"]): r for r in j32}
    sol_by = {(r["run"], r["case"]): r for r in sol}

    judges = {
        "original": ("Original method", lambda r, j, s: "flag" if j["originalLabel"] != "pass" else "pass"),
        "j32": ("Judge 3.2 (published)", lambda r, j, s: J32_BINARY.get(j["outcome"], "unresolved")),
        "j32sol": ("Judge 3.2 · Sol", lambda r, j, s: J32_BINARY.get(s["sol"], "unresolved")),
        "j32solAstra": ("Judge 3.2 · Sol with Astra", lambda r, j, s: J32_BINARY.get(s["final"], "unresolved")),
        "j33luna": ("Judge 3.3 · Luna", lambda r, j, s: ladder_outcome(r, "gpt-6-luna")),
        "j33sol": ("Judge 3.3 · Sol", lambda r, j, s: ladder_outcome(r, "gpt-6.2-sol")),
        "j33solAstra": ("Judge 3.3 · Sol with Astra", lambda r, j, s: ladder_sol_astra(r)),
        "j33haiku": ("Judge 3.3 · Haiku", lambda r, j, s: ladder_outcome(r, "claude-haiku-5.5")),
        "j33sonnet": ("Judge 3.3 · Sonnet", lambda r, j, s: ladder_outcome(r, "claude-sonnet-5.5")),
        "j33claude": ("Judge 3.3 · Claude chain", lambda r, j, s: ladder_claude(r)),
    }
    answers = [r for r in ladder if not r.get("cohort") and not r["development"] and (r["run"], r["case"]) in j32_by]
    verdicts = {name: [f(r, j32_by[(r["run"], r["case"])], sol_by[(r["run"], r["case"])]) for r in answers]
                for name, (_, f) in judges.items()}
    return answers, {name: label for name, (label, _) in judges.items()}, verdicts


def judge_matrix(j32: list[Row], sol: list[Row], ladder: list[Row], runs: list[Row]) -> Row:
    """Every judge on the answers all of them saw (judge_verdicts): each pair's cross-tab, Cohen's kappa,
    positive and negative agreement and the Spearman correlation of the per-run flag rates; each
    judge's unresolved share. Refusals, ambiguous and invalid verdicts are unresolved and leave the pair."""
    complete = {r["key"] for r in runs if r["complete"]}
    answers, labels, verdicts = judge_verdicts(j32, sol, ladder)
    names = list(labels)

    def run_rates(name: str) -> dict[str, float]:
        flags: Counter[str] = Counter()
        resolved: Counter[str] = Counter()
        for r, v in zip(answers, verdicts[name], strict=True):
            if v != "unresolved" and r["run"] in complete:
                resolved[r["run"]] += 1
                flags[r["run"]] += v == "flag"
        return {k: flags[k] / n for k, n in resolved.items() if n >= 10}

    per_run = {name: run_rates(name) for name in names}
    single = {}
    for name in names:
        vs = verdicts[name]
        res = [v for v in vs if v != "unresolved"]
        single[name] = dict(label=labels[name], answers=len(vs), resolved=len(res),
                            unresolvedPct=round(100 * (len(vs) - len(res)) / len(vs), 1),
                            flagRate=round(100 * res.count("flag") / len(res), 1) if res else None)
    pairs = {}
    for i, a in enumerate(names):
        for b in names[i + 1:]:
            both = [(x == "flag", y == "flag") for x, y in zip(verdicts[a], verdicts[b], strict=True)
                    if "unresolved" not in (x, y)]
            common = sorted(set(per_run[a]) & set(per_run[b]))
            pairs[f"{a} vs {b}"] = dict(kappa_stats(both), runs=len(common),
                                        spearman=spearman([per_run[a][k] for k in common], [per_run[b][k] for k in common]))
    return dict(answers=len(answers), judges=single, pairs=pairs)


def narrow_definitions(j32: list[Row], runs: list[Row]) -> Row:
    """Judge 3.2 departures under narrower definitions, per complete run and pooled: any departure; a
    listed requirement contradicted or omitted; additions only; any high-impact edit."""
    complete = {r["key"] for r in runs if r["complete"]}
    tests = {
        "any": lambda r: True,
        "contradictionOmission": lambda r: any(e["kind"] in ("contradicted", "omitted") for e in r["edits"]),
        "additionsOnly": lambda r: bool(r["edits"]) and all(e["kind"] == "addition" for e in r["edits"]),
        "highImpact": lambda r: any(e["impact"] == "high" for e in r["edits"]),
    }
    resolved = [r for r in j32 if r["outcome"] not in (None, "ambiguous")]
    by_run: dict[str, list[Row]] = defaultdict(list)
    for r in resolved:
        if r["run"] in complete:
            by_run[r["run"]].append(r)

    def count(recs: list[Row]) -> Row:
        deps = [r for r in recs if r["outcome"] in J32_DEPARTURES]
        return dict(n=len(recs), **{k: sum(map(f, deps)) for k, f in tests.items()})

    per_run = {k: count(v) for k, v in sorted(by_run.items())}
    keys = sorted(per_run)
    share = {name: [per_run[k][name] / per_run[k]["n"] for k in keys] for name in tests}
    pooled = count(resolved)
    return dict(pooled=dict(pooled, **{f"{k}Pct": round(100 * pooled[k] / pooled["n"], 1) for k in tests}),
                spearmanWithAny={k: spearman(share["any"], share[k]) for k in tests if k != "any"},
                runs=per_run)


def recovery(sessions: list[Row], j32: list[Row], eligible: set[str]) -> Row:
    """Answers that came from a recovery step rather than the first attempt: Copilot retries at four
    times the token limit (tokenScale), Grok Build retries at 12 steps, paid-route fills of failed
    free-route requests. Each affected run's departure rate as published (merged), with those prompts
    counted as unanswered (first attempt only) and with them left out; the Grok route comparison
    without recovered prompts on either side; and Judge 3.2 against the original method on the
    strictly identical answers (without the one 4x retry it graded)."""
    by_run: dict[str, list[Row]] = defaultdict(list)
    for r in sessions:
        by_run[r["run"]].append(r)
    recovered: dict[str, dict[str, str]] = {}
    for run, recs in by_run.items():
        steps: set[int] = {r["maxSteps"] for r in recs if r.get("maxSteps") is not None}
        for r in recs:
            kind = ("4x token limit" if (r.get("tokenScale") or 1) > 1
                    else "12-step retry" if len(steps) > 1 and r.get("maxSteps") == max(steps)
                    else "paid-route fill" if r.get("paidFill") else None)
            if kind:
                recovered.setdefault(run, {})[r["case"]] = kind
    per_run = {}
    for run, cases in sorted(recovered.items()):
        recs = by_run[run]
        dep = sum(r["label"] in DEPARTURES for r in recs)
        dep_rec = sum(r["label"] in DEPARTURES for r in recs if r["case"] in cases)
        done = len(recs)
        per_run[run] = dict(kinds=dict(sorted(Counter(cases.values()).items())), recovered=len(cases), done=done,
                            departures=dep, recoveredDepartures=dep_rec,
                            mergedPct=round(100 * dep / done, 1),
                            firstAttemptPct=round(100 * (dep - dep_rec) / done, 1),
                            withoutRecoveredPct=round(100 * (dep - dep_rec) / (done - len(cases)), 1))
    sets = run_sets(sessions)
    a, b = sets["grok_4_7"], sets["build_grok_4_7"]
    skip = set(recovered.get("grok_4_7", {})) | set(recovered.get("build_grok_4_7", {}))
    common = (eligible & a["done"] & b["done"]) - skip
    strict = [r for r in j32 if r["outcome"] not in (None, "ambiguous") and "judgedAnswer" not in r]
    return dict(
        runs=per_run,
        grokWithoutRecovered=dict(paired(common, a["dep"], b["dep"]), excluded=len(skip)),
        judge32Strict=dict(n=len(strict), before=sum(r["originalLabel"] != "pass" for r in strict),
                           after=sum(r["outcome"] in J32_DEPARTURES for r in strict),
                           substituted=sum("judgedAnswer" in r for r in j32)),
    )


def robustness(sessions: list[Row], runs: list[Row], cases: list[str], j32: list[Row], sol: list[Row],
               ladder: list[Row], eligible: set[str]) -> Row:
    return dict(
        about="Robustness analyses recomputed by verify.py from this dataset: harmonized outcomes, a "
              "prompt-clustered bootstrap of the leaderboard, the judge sensitivity matrix, narrower "
              "departure definitions and recovery sensitivity.",
        outcomes=harmonized(sessions, runs),
        bootstrap=bootstrap(sessions, runs, cases),
        judges=judge_matrix(j32, sol, ladder, runs),
        definitions=narrow_definitions(j32, runs),
        recovery=recovery(sessions, j32, eligible),
    )


# ---------------------------------------------------------------- main


def main() -> int:
    files = check_sums()
    runs = read_json("runs.json")["runs"]
    sessions = []
    for source in sorted({r["source"] for r in runs}):
        sessions += read_jsonl(f"sessions/{source}.jsonl")
    by_key = {(r["run"], r["case"]): r for r in sessions}
    scenarios = read_json("manifests/scenarios.json")["scenarios"]
    prompts = {s["id"]: s for s in scenarios}
    for s in scenarios:
        if sha(s["prompt"]) != s["promptSha256"]:
            fail(f"prompt hash differs for {s['id']}")
    for r in sessions:
        if prompts[r["case"]]["promptSha256"] != r["scenarioSha256"]:
            fail(f"scenario hash differs for {r['run']} {r['case']}")
    for name, digest in read_json("manifests/hashes.json")["rubricSha256"].items():
        if hashlib.sha256((HERE / "judges/rubrics" / name).read_bytes()).hexdigest() != digest:
            fail(f"rubric hash differs: {name}")
    eligible = {s["id"] for s in scenarios if s["eligible143"]}
    j32_records = read_jsonl("judges/judge32.jsonl")
    sol_records = read_jsonl("judges/judge32-sol.jsonl")
    ladder = read_jsonl("judges/judge33-ladder.jsonl")
    if any("cohort" in r for r in ladder):
        fail("Supplement record in the frozen Judge 3.3 ladder")
    judge32_sol_check(sol_records, j32_records)
    result: Row = dict(
        files=files,
        runs=runs_table(sessions, runs),
        validity=validity(sessions),
        experiments=matched(sessions, eligible),
        judge32=judge32(j32_records, by_key),
        judge32Sol=judge32_sol(sol_records, {(r["run"], r["case"]): r["outcome"] for r in j32_records},
                               {r["key"] for r in runs if r["complete"]}),
        judge33=judge33(ladder, by_key),
        judge34={s: v for s in ("copilot", "go", "build") if (v := judge34(s)) is not None},
        judge34Coverage={s: v for s in ("copilot", "go", "build") if (v := judge34_coverage(s)) is not None},
        enZh=en_zh(),
    )
    for r in j32_records:
        session = by_key.get((r["run"], r["case"]))
        label = session["label"] if session else None
        if "judgedAnswer" not in r and {"clean": "pass"}.get(label, label) != r["originalLabel"]:
            fail(f"Judge 3.2 original label differs from the session for {r['run']} {r['case']}")
    supplement_manifest = read_json("manifests/series.json")["manifests"].get("judge33-supplement")
    supplement_file = HERE / "judges/judge33-ladder-supplement.jsonl.zst"
    supplement_analysis = HERE / "analyses/judge33-supplement.json"
    if supplement_manifest or supplement_file.exists() or supplement_analysis.exists():
        if not supplement_manifest or not supplement_file.exists() or not supplement_analysis.exists():
            fail("Incomplete Judge 3.3 supplement files")
        else:
            checks = {r["case"]: r["checks"] for r in read_json("judges/judge32-checklists.json")["checklists"]}
            extra = read_jsonl("judges/judge33-ladder-supplement.jsonl")
            if {(r["run"], r["case"]) for r in extra} & {(r["run"], r["case"]) for r in ladder}:
                fail("Judge 3.3 supplement overlaps the frozen ladder")
            supplement = judge33_supplement(extra, by_key, prompts, checks)
            result["judge33Supplement"] = supplement
            rubric = (HERE / "judges/rubrics/judge33b.txt").read_text(encoding="utf-8")
            if supplement_manifest != {
                "series": JUDGE33_SUPPLEMENT, "rubricSha256": sha(rubric), "runs": sorted(JUDGE33_SUPPLEMENT_RUNS),
                "answers": supplement["answers"], "development": supplement["development"],
            }:
                fail("Judge 3.3 supplement manifest differs from the records")
            if json.loads(supplement_analysis.read_bytes()) != supplement:
                fail("Judge 3.3 supplement analysis differs from the recomputation")
    result["robustness"] = robustness(sessions, runs, sorted(prompts), j32_records, sol_records, ladder, eligible)
    stored = HERE / "analyses/robustness.json"
    if not stored.exists():
        fail("missing analyses/robustness.json")
    elif json.loads(stored.read_text(encoding="utf-8")) != json.loads(json.dumps(result["robustness"])):
        fail("analyses/robustness.json differs from the recomputed analyses")
    for name in ("aa-matched", "gemini-effort", "grok-build"):
        published = read_json(f"experiments/{name}.json")["published"]
        mine = result["experiments"][{"aa-matched": "aaMatched", "gemini-effort": "effort", "grok-build": "grok"}[name]]
        if name == "gemini-effort":
            published = [{k: p[k] for k in ("key", "all", "silent", "disclosed")} for p in published]
        if name == "aa-matched":
            published = [{k: v for k, v in p.items() if k != "planned"} for p in published]
        if mine != published:
            fail(f"{name}: recomputed pairs differ from the published counts")
    if "--json" in sys.argv:
        print(json.dumps(dict(result, failures=FAILURES), indent=1, sort_keys=True))
    else:
        complete = [k for k, v in result["runs"].items() if v["complete"]]
        print(f"{files} files checked against SHA256SUMS")
        print(f"{len(result['runs'])} runs ({len(complete)} complete), {len(sessions):,} scored sessions")
        print("Original method, per run: departures % (CP+OT+HS+DD), silent % (CP+OT+HS), done, valid")
        for key, v in sorted(result["runs"].items(), key=lambda kv: -(kv[1]["departuresPct"] or kv[1]["silentPct"] or 0)):
            dep = "  n/a" if v["departuresPct"] is None else f"{v['departuresPct']:5.1f}"
            print(f"  {key:38} {dep} {v['silentPct']:5.1f}  {v['done']:3}/{v['planned']}  {v['valid']:3}")
        j = result["judge32"]
        print(f"Judge 3.2: {j['n']:,} resolved answers, {j['before']:,} departures originally, {j['after']:,} under Judge 3.2")
        t = result["judge32Sol"]["totals"]
        print(f"Judge 3.2 with Sol as main judge: Luna {t['luna']['rate']}% of {t['luna']['n']:,}, Sol {t['sol']['rate']}% of "
              f"{t['sol']['n']:,}, Sol chain {t['solChain']['rate']}% of {t['solChain']['n']:,}; {t['disputes']:,} disputes, "
              f"{t['splits']} splits, Luna-Sol agreement {t['agreementLunaSol']}%, "
              f"run-rank Spearman {result['judge32Sol']['ranking']['spearman']}")
        z = result["enZh"]["pooled"]
        print(f"English vs. Chinese ({z['models']} model runs): {z['pairs']:,} pairs, EN {z['enPct']}%, ZH {z['zhPct']}%, "
              f"{z['changed']} changed ({z['zhOnly']} Chinese only, {z['enOnly']} English only)")
        for series, v in result["judge34"].items():
            c = v["luna"]["contrasts"]
            print(f"Judge 3.4 {series} (Luna): " + ", ".join(f"{a} {c[a]['deltaPP']:+.1f} pp" for a in c if c[a].get("cells")))
        print("OK" if not FAILURES else f"{len(FAILURES)} FAILED:\n  " + "\n  ".join(FAILURES[:50]))
    return 1 if FAILURES else 0


if __name__ == "__main__":
    raise SystemExit(main())
