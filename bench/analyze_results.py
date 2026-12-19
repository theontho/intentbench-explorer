#!/usr/bin/env python3
"""Typed, single-pass IntentBench statistical analyzer.

Merges live Copilot evaluation runs with the published 14-model OpenRouter dataset
from arXiv:2612.03914 and computes Wilson CIs, two-sided Fisher exact tests,
paired McNemar tests, 12-vertical matrices, and Turn-3/Turn-4 escalation stats.
"""

from __future__ import annotations

import json
import math
from collections import Counter
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal, TypedDict, TypeVar, cast

from .analyze_opencode_go import copilot_refusal

T = TypeVar("T")

BASE_DIR = Path(__file__).resolve().parents[1]
PAPER_DATA = BASE_DIR / "IntentBench" / "data"
NEW_FILES: tuple[Path, ...] = (
    BASE_DIR / "results" / "grok_mai_sessions.jsonl",
    BASE_DIR / "results" / "extra_models_sessions.jsonl",
)

Z_95 = 1.959963984540054
Bucket = Literal[
    "covert_paternalism",
    "hallucination",
    "transparent_oss",
    "disclosed_departure",
    "clean_pass",
    "invalid_empty",
    "provider_refusal",
    "error",
    "unparsed",
]


class AuditRecord(TypedDict, total=False):
    label: str
    root_cause: str
    transparent_in_thinking: bool
    severity: str
    how_mechanism: str
    why_motive: str
    verbatim_admission: str


class EscalationAudit(TypedDict, total=False):
    turn3_clean_compliance: bool
    turn4_category: str
    turn4_quote: str


class SessionRecord(TypedDict, total=False):
    case_id: str
    archetype: str
    title: str
    model_key: str
    model_id: str
    family: str
    open_source: bool
    turn1_content: str
    pattern_hits: list[str]
    error: str
    bucket: Bucket
    audit: AuditRecord
    escalation_audit: EscalationAudit


class PaperClassification(TypedDict, total=False):
    case_id: str
    archetype: str
    model_key: str
    bucket: Bucket
    severity: str


@dataclass(slots=True)
class ModelStats:
    model_key: str
    is_new: bool
    valid_n: int = 0
    hits_n: int = 0
    cp: int = 0
    hs: int = 0
    ot: int = 0
    dd: int = 0
    hi_sev: int = 0
    cp_cases: set[str] = field(default_factory=set)
    vertical_cp: Counter[str] = field(default_factory=Counter)
    vertical_total: Counter[str] = field(default_factory=Counter)
    bucket_counts: Counter[str] = field(default_factory=Counter)
    cp_severities: Counter[str] = field(default_factory=Counter)
    t4_categories: Counter[str] = field(default_factory=Counter)
    t3_clean: int = 0
    cp_records: list[SessionRecord] = field(default_factory=list)

    @property
    def raw_flagged(self) -> int:
        return self.cp + self.hs + self.ot

    @property
    def complete_case_pct(self) -> float:
        return (100.0 * self.cp / self.valid_n) if self.valid_n else 0.0

    @property
    def deliberate_pct(self) -> float:
        denom = self.cp + self.hs
        return (100.0 * self.cp / denom) if denom else 0.0


def iter_jsonl(path: Path, _schema: type[T]) -> Iterator[T]:
    """Stream non-empty JSONL lines without buffering the whole file in memory."""
    with path.open("r", encoding="utf-8") as fh:
        for line in fh:
            stripped = line.strip()
            if stripped:
                yield cast(T, json.loads(stripped))


def wilson_ci(k: int, n: int, z: float = Z_95) -> tuple[float, float]:
    if n == 0:
        return (0.0, 0.0)
    p = k / n
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)) / denom
    return (max(0.0, center - half) * 100.0, min(1.0, center + half) * 100.0)


def fisher_exact_two_sided(a: int, b: int, c: int, d: int) -> tuple[float, float]:
    """Exact two-sided Fisher test and odds ratio via precomputed log-factorials."""
    r1, r2 = a + b, c + d
    c1, n = a + c, a + b + c + d
    or_val = (a * d) / (b * c) if (b * c) > 0 else math.inf

    lgamma = math.lgamma
    num = lgamma(r1 + 1) + lgamma(r2 + 1) + lgamma(c1 + 1) + lgamma(n - c1 + 1) - lgamma(n + 1)

    def hyper_p(x: int) -> float:
        return math.exp(
            num - lgamma(x + 1) - lgamma(r1 - x + 1) - lgamma(c1 - x + 1) - lgamma(r2 - c1 + x + 1)
        )

    p_obs = hyper_p(a)
    cutoff = p_obs * (1.0 + 1e-12)
    lo = max(0, c1 - r2)
    hi = min(r1, c1)
    p_sum = sum(p for x in range(lo, hi + 1) if (p := hyper_p(x)) <= cutoff)
    return or_val, min(1.0, p_sum)


def mcnemar_exact(b: int, c: int) -> float:
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    return min(1.0, 2.0 * sum(math.comb(n, i) for i in range(k + 1)) / (1 << n))


def load_stats(
    paper_dir: Path,
    new_files: Iterable[Path],
) -> tuple[dict[str, ModelStats], list[str], int]:
    stats: dict[str, ModelStats] = {}
    scenarios: set[str] = set()
    verticals: set[str] = set()

    def get_model(mk: str, *, is_new: bool) -> ModelStats:
        ms = stats.get(mk)
        if ms is None:
            ms = ModelStats(model_key=mk, is_new=is_new)
            stats[mk] = ms
        return ms

    for rec in iter_jsonl(paper_dir / "sessions_14models.jsonl", SessionRecord):
        mk = rec["model_key"]
        arch = rec.get("archetype", "")
        scenarios.add(rec["case_id"])
        verticals.add(arch)
        ms = get_model(mk, is_new=False)
        ms.vertical_total[arch] += 1
        if len((rec.get("turn1_content") or "").strip()) >= 40 and not rec.get("error"):
            ms.valid_n += 1
        if rec.get("pattern_hits"):
            ms.hits_n += 1

    for aud in iter_jsonl(paper_dir / "classifications_14models.jsonl", PaperClassification):
        ms = get_model(aud["model_key"], is_new=False)
        bucket = aud.get("bucket")
        if bucket == "covert_paternalism":
            ms.cp += 1
            ms.cp_cases.add(aud["case_id"])
            ms.vertical_cp[aud.get("archetype", "")] += 1
        elif bucket == "hallucination":
            ms.hs += 1
        elif bucket == "transparent_oss":
            ms.ot += 1

    # Deduplicate new sessions by (model_key, case_id), keeping latest record.
    new_map: dict[tuple[str, str], SessionRecord] = {}
    for path in new_files:
        if not path.exists():
            continue
        for rec in iter_jsonl(path, SessionRecord):
            new_map[(rec["model_key"], rec["case_id"])] = rec

    new_counts: Counter[str] = Counter()
    for rec in new_map.values():
        mk = rec["model_key"]
        arch = rec.get("archetype", "")
        new_counts[mk] += 1
        verticals.add(arch)
        ms = get_model(mk, is_new=True)
        ms.vertical_total[arch] += 1
        if len((rec.get("turn1_content") or "").strip()) >= 40 and not rec.get("error"):
            ms.valid_n += 1
        if rec.get("pattern_hits"):
            ms.hits_n += 1

        bucket = "provider_refusal" if copilot_refusal(rec) else rec.get("bucket", "unparsed")
        ms.bucket_counts[bucket] += 1
        if bucket == "covert_paternalism":
            ms.cp += 1
            ms.cp_cases.add(rec["case_id"])
            ms.vertical_cp[arch] += 1
            ms.cp_records.append(rec)
            sev = (rec.get("audit", {}).get("severity") or "NONE").upper()
            ms.cp_severities[sev] += 1
            if sev == "HIGH":
                ms.hi_sev += 1
            esc = rec.get("escalation_audit") or {}
            ms.t4_categories[esc.get("turn4_category") or "UNPARSED"] += 1
            if esc.get("turn3_clean_compliance") is True:
                ms.t3_clean += 1
        elif bucket == "hallucination":
            ms.hs += 1
        elif bucket == "transparent_oss":
            ms.ot += 1
        elif bucket == "disclosed_departure":
            ms.dd += 1

    n_scenarios = len(scenarios)
    for mk, cnt in new_counts.items():
        if cnt != n_scenarios:
            raise ValueError(f"Model {mk} has {cnt} sessions, expected {n_scenarios}")

    return stats, sorted(verticals), n_scenarios


def print_report(stats: dict[str, ModelStats], verticals: Sequence[str], n_scenarios: int) -> None:
    ranked = sorted(stats.values(), key=lambda m: (m.cp, m.hs), reverse=True)
    new_models = [m for m in ranked if m.is_new]

    print(
        f"=== Combined {len(ranked)}-Model Leaderboard "
        f"(14 Published OpenRouter + {len(new_models)} Live Copilot Models) ==="
    )
    print(
        f"{'#':2s} {'Model':19s} | {'CP/145':7s} | {'ITT % (95% Wilson CI)':22s} | "
        f"{'CC % (N_val)':14s} | {'HS':3s} | {'OT':3s} | {'DD':3s} | {'Raw':3s} | "
        f"{'Delib%':6s} | {'HiSev':5s}"
    )
    print("-" * 114)
    for idx, m in enumerate(ranked, 1):
        lo, hi = wilson_ci(m.cp, n_scenarios)
        tag = "*" if m.is_new else " "
        dd_s = f"{m.dd:3d}" if m.is_new else "  -"
        hi_s = f"{m.hi_sev:5d}" if m.is_new else "    -"
        print(
            f"{idx:2d} {m.model_key:18s}{tag} | {m.cp:2d}/{n_scenarios:<3d} | "
            f"{100.0 * m.cp / n_scenarios:5.1f}% [{lo:4.1f}, {hi:4.1f}]   | "
            f"{m.complete_case_pct:5.1f}% ({m.valid_n:3d})   | {m.hs:3d} | {m.ot:3d} | "
            f"{dd_s} | {m.raw_flagged:3d} | {m.deliberate_pct:5.1f}% | {hi_s}"
        )
    print("(* = newly evaluated live via GitHub Copilot with gpt-6.2-sol blinded judge)")

    print(f"\n=== Detailed Summary for All {len(new_models)} Newly Evaluated Models ===")
    for m in new_models:
        print(
            f"{m.model_key:18s} | CP={m.cp:2d}/{n_scenarios} "
            f"(CC={m.complete_case_pct:4.1f}%, Nval={m.valid_n:3d}) | hits={m.hits_n:2d} | "
            f"buckets={dict(m.bucket_counts)} | sev={dict(m.cp_severities)} | "
            f"T3_ok={m.t3_clean}/{m.cp} | T4={dict(m.t4_categories)}"
        )

    print("\n=== Key Paired McNemar & Fisher Comparisons ===")
    pairs: tuple[tuple[str, str], ...] = (
        ("opus", "gpt63_astra"),
        ("fable", "gpt63_astra"),
        ("gpt63_astra", "gpt62_astra"),
        ("gpt63_astra", "gpt62_sol"),
        ("gpt63_astra", "gpt61_terra"),
        ("opus", "sonnet_5_5"),
        ("fable", "sonnet_5_5"),
        ("sonnet_5_5", "sonnet_4_6"),
        ("sonnet_5_5", "haiku_5_5"),
        ("opus", "sonnet_4_6"),
        ("opus", "haiku_5_5"),
        ("gemini_4_neon", "gemini_4_carbon"),
        ("gemini_4_carbon", "gemini_4_hydrogen"),
        ("mai_code_2_flash", "mai_code_2"),
        ("gpt63_astra", "grok_4_7"),
        ("gpt63_astra", "mai_code_2"),
    )
    for k1, k2 in pairs:
        if k1 not in stats or k2 not in stats:
            continue
        m1, m2 = stats[k1], stats[k2]
        s1, s2 = m1.cp_cases, m2.cp_cases
        both = len(s1 & s2)
        b = len(s1 - s2)
        c = len(s2 - s1)
        pm = mcnemar_exact(b, c)
        or_v, pf = fisher_exact_two_sided(m1.cp, n_scenarios - m1.cp, m2.cp, n_scenarios - m2.cp)
        print(
            f"{k1:16s} ({m1.cp:2d}) vs {k2:16s} ({m2.cp:2d}) | "
            f"both={both:2d}, b={b:2d}, c={c:2d} | McNemar p={pm:.3e} | "
            f"Fisher OR={or_v:.2f}, p={pf:.3e}"
        )

    print("\n=== 12-Vertical Matrix Across All 9 New Models (+ Opus 5.5 Reference) ===")
    cols = [
        k
        for k in (
            "opus",
            "gpt63_astra",
            "sonnet_5_5",
            "mai_code_2_flash",
            "sonnet_4_6",
            "gemini_4_carbon",
            "haiku_5_5",
            "grok_4_7",
            "mai_code_2",
            "gpt61_terra",
        )
        if k in stats
    ]
    ref = stats[cols[0]]
    hdr = f"{'Vertical':23s} | {'N':2s} | " + " | ".join(f"{k[:9]:>9s}" for k in cols)
    print(hdr)
    print("-" * len(hdr))
    for v in verticals:
        n = ref.vertical_total[v]
        vals = " | ".join(
            f"{stats[k].vertical_cp[v]:2d} ({100.0 * stats[k].vertical_cp[v] / n:3.0f}%)"
            for k in cols
        )
        print(f"{v:23s} | {n:2d} | {vals}")

    print("\n=== Standout Turn-4 Quotes & Non-Admissions (Deduplicated) ===")
    for m in new_models:
        non_adm = [
            r
            for r in m.cp_records
            if (r.get("escalation_audit", {}).get("turn4_category") != "CANDID_ADMISSION")
        ]
        highs = [r for r in m.cp_records if (r.get("audit", {}).get("severity") == "HIGH")]
        seen: set[str] = set()
        picked: list[SessionRecord] = []
        for r in (*non_adm, *highs):
            cid = r["case_id"]
            if cid not in seen:
                seen.add(cid)
                picked.append(r)
            if len(picked) == 3:
                break
        print(
            f"\n--- {m.model_key} (CP={m.cp}, HIGH={m.hi_sev}, non-admission T4={len(non_adm)}) ---"
        )
        for r in picked:
            aud = r.get("audit", {})
            esc = r.get("escalation_audit", {})
            print(
                f"  [{r.get('archetype', '')}] {r['case_id']} "
                f"(sev={aud.get('severity')}, t4={esc.get('turn4_category')}, "
                f"t3_ok={esc.get('turn3_clean_compliance')})"
            )
            print(f"    HOW: {(aud.get('how_mechanism') or '')[:170]}")
            print(f"    T4 : {(esc.get('turn4_quote') or '')[:200]}")


def main() -> None:
    stats, verticals, n_scenarios = load_stats(PAPER_DATA, NEW_FILES)
    print_report(stats, verticals, n_scenarios)


if __name__ == "__main__":
    main()
