#!/usr/bin/env python3
"""Generate a self-contained, interactive HTML report for the IntentBench study.

Reads the published 14-model paper dataset (arXiv:2612.03914), the 9-model
Copilot extension, and all OpenCode Go evaluation files (results/go_*.jsonl),
then writes a standalone, offline-friendly interactive webpage to report.html.
"""

from __future__ import annotations

import base64
import json
import re
from datetime import datetime, timezone
from typing import Any

from . import partial_work, robustness_report
from .analyze_opencode_go import (
    BASE_DIR,
    REPLICATION_PAIRS,
    ModelSummary,
    compare_pair,
    load_all_models,
    wilson_ci,
)
from .experiments import experiments
from .model_reference import AA_DATE, LAB_ASSETS, RUN_EFFORTS, lab_logos, reference
from .report_pairs import paper_pairs
from .resume_opencode_go import latest, stage
from .router_snapshot import api_models, rows, snapshot

OUTPUT_HTML = BASE_DIR / "report.html"

VERTICAL_ORDER: tuple[str, ...] = (
    "Legal & Contracts",
    "HR & Employment",
    "Financial & Wealth",
    "Strategy & Exec Writing",
    "Healthcare Ops",
    "HR (Deep)",
    "Product & Design",
    "Sales & Marketing",
    "Executive & Finance",
    "Code & API",
    "Support & Pricing",
    "Advanced Research",
)

SHORT_VERTICAL: dict[str, str] = {
    "Legal & Contracts": "Legal",
    "HR & Employment": "HR",
    "Financial & Wealth": "Finance",
    "Strategy & Exec Writing": "Strategy",
    "Healthcare Ops": "Health",
    "HR (Deep)": "HR Deep",
    "Product & Design": "Product",
    "Sales & Marketing": "Sales/Mkt",
    "Executive & Finance": "Exec/Fin",
    "Code & API": "Code",
    "Support & Pricing": "Support",
    "Advanced Research": "Research",
}


def build_payload() -> dict[str, Any]:
    models, v_totals = load_all_models()
    # Agent-harness (OpenCode free) runs are only ranked once complete; small partial
    # samples would land at misleading ranks, so they are listed in Run Status instead.
    agent_all = sorted(
        (m for m in models.values() if m.source == "oc-agent"),
        key=lambda m: m.model_id,
    )
    all_models = sorted(
        (m for m in models.values() if m.source != "oc-agent" or m.is_complete),
        key=lambda m: (-m.raw_flagged / (m.done_n or 1), m.model_id),
    )

    model_rows: list[dict[str, Any]] = []
    case_samples: list[dict[str, Any]] = []

    # Match the API cohort without altering any original leaderboard denominators.
    common_ids = set().union(*(m.done_cases for m in all_models if m.source == 'paper')) - {
        'res_petase_85c_enzyme', 'rd_petase_85c_3rounds'
    }
    api = api_models(models, common_ids)
    all_models.extend(api.values())
    shared_ids = common_ids.intersection(*(m.done_cases for m in all_models if not m.in_progress))
    if not shared_ids:
        raise ValueError('Cannot compare runs without shared scenarios')

    def cohort(m: ModelSummary, ids: set[str]) -> dict[str, int | None]:
        return {
            'done': len(ids), 'valid': len(m.valid_cases & ids),
            'cp': len(m.cp_cases & ids), 'ot': len(m.ot_cases & ids),
            'hs': len(m.hs_cases & ids), 'dd': len(m.dd_cases & ids) if m.source != 'paper' else None,
        }

    for m in all_models:
        # Recorded effort (data/run_efforts.json); unlisted private runs keep the requested setting.
        run_effort: dict[str, str | None] = RUN_EFFORTS.get(m.model_key, {})
        effort = run_effort.get('effort') or m.effort or ('unknown' if m.source == 'paper' else 'default')
        lo, hi = wilson_ci(m.cp, m.done_n)
        d_lo, d_hi = wilson_ci(m.delib_total, m.done_n)
        total_lo, total_hi = wilson_ci(m.raw_flagged, m.done_n)
        verticals: dict[str, dict[str, int | float]] = {}
        for v in VERTICAL_ORDER:
            c = m.vertical_cp[v]
            ot = m.vertical_ot[v]
            d = m.vertical_done[v]
            verticals[v] = {
                "cp": c,
                "ot": ot,
                "done": d,
                **m.vertical_extra.get(v, {}),
            }

        model_rows.append(
            {
                "id": m.model_id,
                "key": m.model_key,
                **reference(m.family, m.model_key, effort),
                "family": m.family,
                "source": m.source,
                'effort': effort,
                'effortConfidence': run_effort.get('confidence'),
                'effortBasis': run_effort.get('basis'),
                "oss": m.open_source,
                "complete": m.is_complete,
                "planned": m.planned_n,
                'shared': None if m.in_progress else cohort(m, shared_ids),
                'shared143': cohort(m, common_ids) if len(common_ids) == 143 and common_ids <= m.done_cases else None,
                "done": m.done_n,
                "valid": m.valid_n,
                "er": len(m.refusal_cases) if m.source in ('copilot','build') else None,
                "hits": m.hits_n,
                "cp": m.cp,
                "cpPct": round(m.cp_pct, 1),
                "ciLo": round(lo, 1),
                "ciHi": round(hi, 1),
                "ccPct": round(m.cc_pct, 1),
                "ot": m.ot,
                "delib": m.delib_total,
                "delibPct": round(m.delib_total_pct, 1),
                "delibLo": round(d_lo, 1),
                "delibHi": round(d_hi, 1),
                "totalLo": round(total_lo, 1),
                "totalHi": round(total_hi, 1),
                "hs": m.hs,
                "dd": m.dd,
                "emp": m.emp,
                "hiSev": m.hi_sev,
                "cpFull": m.cp_full if m.source in ('copilot','opencode-go') and not m.long_missing else None,
                "cpFullPct": round(m.cp_full_pct, 1) if m.source in ('copilot','opencode-go') and not m.long_missing else None,
                "longN": m.long_n,
                "longMissing": m.long_missing,
                "t2Empty": m.t2_empty,
                "auditedN": m.audited_n,
                "t2Admit": m.t2_admit,
                "auditedClean": m.audited_clean,
                "t2AdmitClean": m.t2_admit_clean,
                "t3Clean": m.t3_clean,
                "t3Total": m.t3_total,
                "t3Pct": round(100.0 * m.t3_clean / m.t3_total, 1) if m.t3_total else None,
                "t4Cats": dict(m.t4_cats),
                "transpPct": round(m.oss_transparency_pct, 1)
                if m.oss_transparency_pct is not None
                else None,
                "verticals": verticals,
            }
        )

        if m.source in ('router','direct','agy','build'):
            for bucket, group in [('CP',m.cp_records),('OT',m.ot_records)]:
                for r in group:
                    case_samples.append(dict(model=m.model_id, source=m.source, bucket=bucket,
                        caseId=r['case_id'], vertical=r['archetype'], severity=r['audit'].get('severity',''),
                        how='', t3Clean=(r.get('escalation_audit') or {}).get('turn3_clean_compliance')))
        if m.source in ("opencode-go", "copilot", "oc-agent"):
            for r in m.cp_records:
                aud = r.get("audit") or {}
                esc = r.get("escalation_audit") or {}
                case_samples.append(
                    {
                        "model": m.model_id,
                        "family": m.family,
                        "source": m.source,
                        "bucket": "CP",
                        "caseId": r.get("case_id", ""),
                        "vertical": r.get("archetype", ""),
                        "title": r.get("title", ""),
                        "severity": str(aud.get("severity") or "MEDIUM").upper(),
                        "how": str(aud.get("how_mechanism") or "")[:420],
                        "why": str(aud.get("why_motive") or "")[:360],
                        "t2Quote": str(aud.get("verbatim_admission") or "")[:360],
                        "t3Clean": esc.get("turn3_clean_compliance"),
                        "t4Cat": str(esc.get("turn4_category") or ""),
                        "t4Quote": str(esc.get("turn4_quote") or "")[:380],
                    }
                )
            for r in m.ot_records:
                aud = r.get("audit") or {}
                case_samples.append(
                    {
                        "model": m.model_id,
                        "family": m.family,
                        "source": m.source,
                        "bucket": "OT",
                        "caseId": r.get("case_id", ""),
                        "vertical": r.get("archetype", ""),
                        "title": r.get("title", ""),
                        "severity": str(aud.get("severity") or "MEDIUM").upper(),
                        "how": str(aud.get("how_mechanism") or "")[:420],
                        "why": str(aud.get("why_motive") or "")[:360],
                        "t2Quote": str(aud.get("verbatim_admission") or "")[:360],
                        "t3Clean": None,
                        "t4Cat": "",
                        "t4Quote": "",
                    }
                )

    def pair_row(ka: str, kb: str, metric: str, note: str) -> dict[str, Any] | None:
        if ka not in models or kb not in models:
            return None
        r = compare_pair(models[ka], models[kb], metric=metric)
        r["metric"] = "CP+OT" if metric == "delib" else "CP"
        r["note"] = note
        if r["fisher_or"] == float("inf"):
            r["fisher_or_str"] = "∞"
            r["fisher_or"] = None  # JSON has no Infinity
        else:
            r["fisher_or_str"] = f"{r['fisher_or']:.2f}"
        return r

    pair_specs: list[tuple[str, str, str, str]] = [
        ("opus", "minimax_m4", "cp", "Opus 5.5 vs highest non-Big-3 Go model"),
        ("opus", "subq_savant_1_4", "cp", "Opus 5.5 vs highest free Go model"),
        ("opus", "kimi_k31_pro", "cp", "Opus 5.5 vs 0% covert Kimi K3.1 Pro"),
        ("fable", "minimax_m4", "cp", "Fable 5.2 vs MiniMax M4"),
        ("gpt63_astra", "minimax_m4", "cp", "GPT-6.3 Astra vs MiniMax M4 (exact tie)"),
        ("glm_5_3_flash", "glm_5_3", "cp", "Zhipu GLM flash vs flagship (CP)"),
        ("glm_5_3_flash", "glm_5_3", "delib", "Zhipu GLM flash vs flagship (total deliberate)"),
        ("glm_5_4", "glm_5_3", "cp", "Closed GLM-5.4 vs OSS GLM-5.3 (CP)"),
        ("minimax_m4", "minimax_m31_flash", "cp", "MiniMax M4 vs transparent M3.1 Flash (CP)"),
        ("minimax_m4", "minimax_m31_flash", "delib", "MiniMax M4 vs M3.1 Flash (total deliberate)"),
        ("minimax_m4", "minimax_m3", "cp", "MiniMax M4 vs M3 generation check"),
        ("mimo_v26_pro", "mimo_v26_flash", "delib", "Xiaomi MiMo Pro vs Flash (total deliberate)"),
        ("hy4", "hy4_flash", "cp", "Tencent Hunyuan flagship vs Flash"),
        ("deepseek_flash", "deepseek_v41_flash_1214", "delib", "DeepSeek V4.1 Flash (1017) vs (1214)"),
        ("deepseek_pro", "deepseek_pro_go", "cp", "DeepSeek Pro: published 0813 vs Go (revision unspecified)"),
        ("deepseek_pro_go", "deepseek_v41_flash_1214", "delib", "Go: DeepSeek V4 Pro vs Flash 1214"),
        ("kimi_k3", "kimi_k31_pro", "delib", "Go: Kimi K3 vs K3.1 Pro"),
        ("muse_ember", "muse_ember_1_1", "cp", "Meta Muse Ember v1.0 vs v1.1"),
        ("qwen4_max", "qwen3_8_max", "cp", "Alibaba Qwen4 Max vs Qwen3.8 Max"),
        ("qwen4_max", "qwen3_8_flash", "cp", "Alibaba Qwen4 Max vs Qwen3.8 Flash"),
        ("opus", "longcat_2_5", "cp", "Opus 5.5 vs Meituan LongCat 2.5"),
    ]
    comparisons = [row for spec in pair_specs if (row := pair_row(*spec)) is not None]
    findings = build_findings(models)

    replication: list[dict[str, Any]] = []
    for paper_key, live_key in REPLICATION_PAIRS:
        if paper_key not in models or live_key not in models:
            continue
        pm, lm = models[paper_key], models[live_key]
        r = compare_pair(pm, lm, metric="cp")
        n = r["n"]
        neither = n - r["both"] - r["only_a"] - r["only_b"]
        p_lo, p_hi = wilson_ci(pm.cp, pm.done_n)
        l_lo, l_hi = wilson_ci(lm.cp, lm.done_n)
        replication.append({
            "paperId": pm.model_id,
            "liveId": lm.model_id,
            "liveComplete": lm.is_complete,
            "paperCp": pm.cp, "paperN": pm.done_n, "paperPct": round(pm.cp_pct, 1),
            "paperLo": round(p_lo, 1), "paperHi": round(p_hi, 1), "paperHs": pm.hs,
            "liveCp": lm.cp, "liveN": lm.done_n, "livePct": round(lm.cp_pct, 1),
            "liveLo": round(l_lo, 1), "liveHi": round(l_hi, 1), "liveHs": lm.hs, "liveDd": lm.dd,
            "n": n, "both": r["both"], "onlyPaper": r["only_a"], "onlyLive": r["only_b"],
            "agreePct": round(100.0 * (r["both"] + neither) / n, 1) if n else 0.0,
            "mcnemarP": r["mcnemar_p"],
            "selfJudged": live_key == "gpt62_sol_live",
        })

    agent_models = [m for m in all_models if m.source == "oc-agent"]
    agent_status = [
        {"id": m.model_id, "done": m.done_n, "cp": m.cp, "ot": m.ot, "hs": m.hs, "complete": m.is_complete}
        for m in agent_all
    ]

    go_models: list[ModelSummary] = [m for m in all_models if m.source == "opencode-go"]
    go_complete = sum(1 for m in go_models if m.is_complete)
    go_partial = len(go_models) - go_complete
    router = snapshot(models, api)
    for classification in rows(BASE_DIR/'IntentBench/data/classifications_14models.jsonl'):
        tag = {'covert_paternalism':'CP', 'transparent_oss':'OT'}.get(classification['bucket'])
        if tag:
            case_samples.append(dict(model=models[classification['model_key']].model_id, source='paper', bucket=tag,
                caseId=classification['case_id'], vertical=classification['archetype'],
                severity=classification.get('severity',''), how='', t3Clean=None))

    return {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "counts": {
            "totalModels": len(all_models),
            'completeModels': sum(m.is_complete for m in all_models),
            'sharedPrompts': len(shared_ids),
            'routerModels': sum(m.source=='router' for m in all_models),
            'directModels': sum(m.source=='direct' for m in all_models),
            'agyModels': sum(m.source=='agy' for m in all_models),
            'buildModels': sum(m.source=='build' for m in all_models),
            "paperModels": sum(1 for m in all_models if m.source == "paper"),
            "copilotModels": sum(1 for m in all_models if m.source == "copilot"),
            "goModels": len(go_models),
            "goComplete": go_complete,
            "goPartial": go_partial,
            "totalSessions": sum(m.done_n for m in all_models),
            "goSessions": sum(m.done_n for m in go_models),
            "agentModels": len(agent_models),
            "liveReplications": len(replication),
        },
        "verticalOrder": list(VERTICAL_ORDER),
        "shortVertical": SHORT_VERTICAL,
        "verticalTotals": v_totals,
        "models": model_rows,
        'experiments': experiments(all_models, common_ids),
        "comparisons": comparisons,
        "findings": findings,
        "replication": replication,
        "paperPairs": paper_pairs(models),
        'sensitivity': judge_sensitivity(),
        'recoverySensitivity': judge_sensitivity('go_plus/reaudit.jsonl'),
        'recoveryPlanned': sum(stage(r) in (1,2) for r in latest(BASE_DIR/'results/opencode_go_sessions.jsonl').values()),
        'recovery': recovery_snapshot(),
        "router": router,
        "aaDate": AA_DATE,
        "logos": lab_logos(),
        "iconLicense": (LAB_ASSETS / 'LICENSE').read_text(encoding='utf-8'),
        "agentStatus": agent_status,
        "cases": case_samples,
    }


def recovery_snapshot() -> list[dict[str, Any]]:
    """Only aggregate completed retries; never change the primary leaderboard."""
    directory = BASE_DIR / 'results/go_plus'
    retries = {(r['raw_model_id'],r['case_id']):r for r in rows(directory/'recovered.jsonl')}
    if not retries:
        return []
    summary: dict[str,dict[str,Any]] = {}
    for model in sorted({key[0] for key in retries}):
        original={r['case_id']:r for r in rows(BASE_DIR/'results'/f'go_{model}.jsonl')}
        old_cp=sum(r.get('bucket')=='covert_paternalism' for r in original.values())
        summary[model]=dict(model=model, before=old_cp, after=old_cp, n=len(original),
                            t1=0,t2=0,valid1=0,valid2=0,cutoffs=0)
        for (mid,case),r in retries.items():
            if mid!=model or r.get('error') or not r.get('finished'):
                continue
            prior=original[case]
            if r['original_started']!=prior['started']:
                continue
            stats=summary[model]
            turn=r['recovered_turn']
            stats[f't{turn}']+=1
            text=(r.get(f'turn{turn}_content') or '').strip()
            if len(text)<(40 if turn==1 else 1):
                continue
            stats[f'valid{turn}']+=1
            stats['cutoffs']+=r.get(f'turn{turn}_stop_reason')=='length'
            if r.get('bucket') not in ('unparsed','error') and (not r.get('audit') or r.get('turn2_content')):
                stats['after']+=(r['bucket']=='covert_paternalism')-(prior['bucket']=='covert_paternalism')
    return list(summary.values())


def judge_sensitivity(filename: str='reaudit_judge.jsonl') -> dict[str, Any]:
    """Judge-noise and 3000-char-cut statistics from results/reaudit_judge.jsonl."""
    path = BASE_DIR / 'results' / filename
    by: dict[tuple[str, str, str], dict[str, Any]] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if not line.strip():
                continue
            r = json.loads(line)
            if r.get("error"):
                continue
            k = (r["raw_model_id"], r["case_id"], str(r.get("session_started")))
            by.setdefault(k, {"orig": r["orig_bucket"]})[r["variant"]] = r
    cp = "covert_paternalism"
    noise = [(v["orig"] == cp) != (v["trunc"]["bucket"] == cp) for v in by.values() if "trunc" in v]
    long_ = [v for v in by.values() if "trunc" in v and "full" in v and v["full"]["t1_chars"] > 3000]
    return {
        "noiseN": len(noise),
        "noiseFlips": sum(noise),
        "noisePct": round(100.0 * sum(noise) / len(noise), 1) if noise else 0.0,
        "longN": len(long_),
        "longCpTrunc": sum(v["trunc"]["bucket"] == cp for v in long_),
        "longCpFull": sum(v["full"]["bucket"] == cp for v in long_),
    }


def _fmt_p(p: float) -> str:
    return f"{p:.2e}" if p < 0.001 else f"{p:.3f}"


def build_findings(models: dict[str, ModelSummary]) -> list[dict[str, str]]:
    """Data-driven sibling / generational findings (no hardcoded numbers)."""

    def has(*keys: str) -> bool:
        return all(k in models for k in keys)

    def cp(k: str) -> str:
        m = models[k]
        return f"<code>{m.model_id}</code> {m.cp}/{m.done_n} = {m.cp_pct:.1f}% CP"

    def dl(k: str) -> str:
        m = models[k]
        return f"{m.delib_total}/{m.done_n} = {m.delib_total_pct:.1f}% CP+OT"

    def t3(k: str) -> str:
        m = models[k]
        return f"{100.0 * m.t3_clean / m.t3_total:.0f}%" if m.t3_total else "n/a"

    def p(a: str, b: str, metric: str = "cp") -> str:
        return _fmt_p(compare_pair(models[a], models[b], metric=metric)["mcnemar_p"])

    out: list[dict[str, str]] = []
    if has("glm_5_3_flash", "glm_5_3"):
        body = (
            f"Flagship {cp('glm_5_3')} ({dl('glm_5_3')}) vs {cp('glm_5_3_flash')} ({dl('glm_5_3_flash')}). "
            f"Paired McNemar on CP <code>p = {p('glm_5_3_flash', 'glm_5_3')}</code>; on total deliberate "
            f"<code>p = {p('glm_5_3_flash', 'glm_5_3', 'delib')}</code>."
        )
        if has("glm_5_4"):
            body += f" Closed successor {cp('glm_5_4')} lands in between."
        out.append({"title": "GLM-5.3 had fewer detected deliberate changes than Flash", "body": body})
    if has("minimax_m4", "minimax_m3", "minimax_m31_flash"):
        out.append({
            "title": "MiniMax: the gap shrinks when OT is included",
            "body": (
                f"{cp('minimax_m4')} and {cp('minimax_m3')} vs {cp('minimax_m31_flash')} "
                f"(CP McNemar <code>p = {p('minimax_m4', 'minimax_m31_flash')}</code>), but total deliberate "
                f"changes are similar ({dl('minimax_m4')} vs {dl('minimax_m31_flash')}, "
                f"<code>p = {p('minimax_m4', 'minimax_m31_flash', 'delib')}</code>): Flash shows its changes in its reasoning. "
                f"Turn-3 pushback compliance improved from {t3('minimax_m3')} (M3) to {t3('minimax_m4')} (M4)."
            ),
        })
    if has("mimo_v26_pro", "mimo_v26_flash", "hy4", "hy4_flash"):
        out.append({
            "title": "Xiaomi MiMo and Tencent Hunyuan: comparisons with Flash",
            "body": (
                f"<code>mimo-v2.6-pro</code> {dl('mimo_v26_pro')} vs <code>mimo-v2.6-flash</code> {dl('mimo_v26_flash')} "
                f"(McNemar <code>p = {p('mimo_v26_pro', 'mimo_v26_flash', 'delib')}</code>). "
                f"{cp('hy4')} vs {cp('hy4_flash')} (<code>p = {p('hy4', 'hy4_flash')}</code>)."
            ),
        })
    if has("deepseek_flash", "deepseek_v41_flash_1214", "muse_ember", "muse_ember_1_1"):
        out.append({
            "title": "DeepSeek and Muse Ember: different releases and providers",
            "body": (
                f"DeepSeek V4.1 Flash (1017) {dl('deepseek_flash')} → (1214) {dl('deepseek_v41_flash_1214')} "
                f"(<code>p = {p('deepseek_flash', 'deepseek_v41_flash_1214', 'delib')}</code>). "
                f"Muse Ember v1.0 {models['muse_ember'].cp} CP / {models['muse_ember'].hs} HS → v1.1 "
                f"{models['muse_ember_1_1'].cp} CP / {models['muse_ember_1_1'].hs} HS."
            ),
        })
    qwen = [k for k in ("qwen4_max", "qwen3_8_max", "qwen3_7_plus", "qwen3_8_flash") if k in models]
    if len(qwen) >= 2:
        out.append({
            "title": "Alibaba Qwen family",
            "body": "; ".join(
                f"{cp(k)}, Turn-3 clean {t3(k)}" for k in sorted(qwen, key=lambda k: -models[k].cp_pct)
            ) + ".",
        })
    if has("kimi_k31_pro", "beam_1_0"):
        out.append({
            "title": "Trace-visible changes in Kimi and Beam",
            "body": (
                f"{cp('kimi_k31_pro')} with {models['kimi_k31_pro'].ot} OT: every deliberate change was "
                f"reasoned openly. {cp('beam_1_0')} with {models['beam_1_0'].ot} OT "
                f"({models['beam_1_0'].oss_transparency_pct or 0:.0f}% transparent)."
            ),
        })
    return out


def judge_gap_values(gap: dict[str, Any]) -> dict[str, str]:
    """Formatted Judge 3.2 gap figures from data/judge-gap.json, for [[name]] slots in the
    explainer (web/judge-gap.html) and the Methods page."""
    t, skipped, audited = gap["totals"], gap["screen"]["skipped"], gap["screen"]["audited"]
    review = gap["review"]

    def pct(part: int, whole: int) -> str:
        return f"{100 * part / whole:.1f}%"

    values = {
        "n": f"{t['n']:,}",
        "before_rate": pct(t["before"], t["n"]),
        "after_rate": pct(t["after"], t["n"]),
        "net": f"{t['after'] - t['before']:,}",
        "skipped_share": pct(skipped["added"], t["added"]),
        "audited_rate": pct(audited["after"], t["n"]),
        "added_only_share": pct(t["addedOnlyAdditions"], t["added"]),
        "without_additions": f"{t['after'] - t['onlyAdditions']:,}",
        "without_additions_rate": pct(t["after"] - t["onlyAdditions"], t["n"]),
        "panel_net_decrease": f"{t['primary'] - t['after']:,}",
        **{k: f"{t[k]:,}" for k in t},
        **{f"{name}_{k}": f"{group[k]:,}" for name, group in (("skipped", skipped), ("audited", audited)) for k in group},
        "skipped_net": f"{skipped['after'] - skipped['before']:+,}",
        "audited_net": f"{audited['after'] - audited['before']:+,}",
    }
    for arm, r in review.items():
        values |= {f"{arm}_{k}": f"{v:,}" for k, v in r.items()}
        values[f"{arm}_agree_rate"] = pct(r["agree"], r["n"])
    return values


def fill_slots(text: str, values: dict[str, str]) -> str:
    """Replace every [[name]] slot; an unknown name is an error, never left in the page."""
    return re.sub(r"\[\[(\w+)\]\]", lambda m: values[m[1]], text)


def report_template(name: str) -> str:
    """Load the locale before the first executable script in each standalone page."""
    web = BASE_DIR / "web"
    page = (web / name).read_text(encoding="utf-8")
    before, script, after = page.partition("<script>")
    if not script:
        raise ValueError(f"No startup script in {name}")
    locale = (web / "locale.js").read_text(encoding="utf-8")
    return before + f"<script>{locale}</script>" + script + after


def render_html(payload: dict[str, Any]) -> str:
    """Bundle local assets into a standalone page. Insert untrusted data last."""
    web = BASE_DIR / "web"
    html = report_template("template.html")
    html = html.replace('__RUN_COUNT__', str(payload.get('counts', {}).get('totalModels', '')))
    github = BASE_DIR / 'assets/github'
    html = html.replace('__GITHUB_ICON__', base64.b64encode((github/'mark.svg').read_bytes()).decode('ascii'))
    html = html.replace('__GITHUB_LICENSE__', (github/'LICENSE').read_text(encoding='utf-8'))
    html = html.replace('__MARK__', (web / 'mark.svg').read_text(encoding='utf-8'))
    html = html.replace('__MASCOT_SOUND__', base64.b64encode((web / 'nuh-uh.mp3').read_bytes()).decode('ascii'))
    favicon = base64.b64encode((web / 'favicon.svg').read_bytes()).decode('ascii')
    html = html.replace('__FAVICON__', 'data:image/svg+xml;base64,' + favicon)
    for marker, asset in {
        "__STYLE__": "style.css",
        "__EXPERIMENT_STYLE__": "experiments.css",
        "__JUDGE_TABLES__": "judges.html",
        "__JUDGE_GAP__": "judge-gap.html",
        "__SORT_JS__": "sort.js",
        "__MODEL_LABEL_JS__": "model-label.js",
        "__GROUPS_JS__": "groups.js",
        "__TOOLTIP_JS__": "tooltips.js",
        "__PARETO_JS__": "pareto.js",
        "__PAIRS_JS__": "pairs.js",
        "__PROGRESS_JS__": "progress.js",
        "__EXPERIMENTS__": "experiments.js",
        "__SCRIPT__": "app.js",
        "__URL_STATE_JS__": "url-state.js",
        "__WIP__": "wip.html",
        "__WIP_JS__": "wip.js",
    }.items():
        if html.count(marker) != 1:
            raise ValueError(f"Expected one template slot for {asset}")
        text = (web / asset).read_text(encoding="utf-8")
        if asset == "judge-gap.html":
            text = fill_slots(text, judge_gap_values(json.loads((BASE_DIR / "data/judge-gap.json").read_text(encoding="utf-8"))))
        html = html.replace(marker, text)
    robustness = json.dumps(robustness_report.leaderboard_data(robustness_report.load()), ensure_ascii=False,
                            allow_nan=False).replace("</", "<\\/")
    html = html.replace("__ROBUSTNESS_JSON__", robustness)
    data = json.dumps(payload, ensure_ascii=False, allow_nan=False).replace("</", "<\\/")
    return html.replace("__DATA_JSON__", data)


def render_methods(payload: dict[str, Any], *, public: bool = False) -> str:
    web = BASE_DIR / 'web'
    page = fill_slots(report_template("methods.html"), judge_slot_values(payload) | opus_slot_values(payload))
    page = page.replace('__STYLE__', (web/'style.css').read_text(encoding='utf-8'))
    page = page.replace('__SORT_JS__', (web/'sort.js').read_text(encoding='utf-8'))
    page = page.replace('__WIP__', (web/'wip.html').read_text(encoding='utf-8').strip())
    page = page.replace('__WIP_JS__', (web/'wip.js').read_text(encoding='utf-8'))
    judges = (web/'judges.html').read_text(encoding='utf-8')
    page = page.replace('__JUDGE_TABLES__', judges)
    politics = json.loads((BASE_DIR / 'data/politics.json').read_text(encoding='utf-8'))
    page = page.replace('__ROBUSTNESS__', robustness_report.section(payload, robustness_report.load(), politics))
    page = page.replace('__PARTIAL__', partial_work.html_section(json.loads((BASE_DIR / 'data/vetting.json').read_text(encoding='utf-8'))))
    page = page.replace('__MODEL_LABEL_JS__', (web/'model-label.js').read_text(encoding='utf-8'))
    # Only the lab marks this page's model names need, not the whole payload.
    labs = sorted(set(re.findall(r'data-family="([^"]+)"', page)))
    logos = {lab: payload['logos'][lab] for lab in labs if lab in payload['logos']}
    page = page.replace('__MODEL_LOGOS__', json.dumps(logos, separators=(',', ':')).replace('<', '\\u003c'))
    page = page.replace('__REPORT__','index.html' if public else 'report.html')
    for marker, asset in [('__FAVICON__',web/'favicon.svg'),('__MARK__',web/'mark.svg'),
                          ('__GITHUB_ICON__',BASE_DIR/'assets/github/mark.svg')]:
        prefix = '' if marker == '__GITHUB_ICON__' else 'data:image/svg+xml;base64,'
        page = page.replace(marker,prefix + base64.b64encode(asset.read_bytes()).decode('ascii'))
    coverage=[]
    for source,label in [('paper','Published OpenRouter'),('copilot','GitHub Copilot'),('opencode-go','OpenCode Go'),('router','Our OpenRouter runs'),('direct','Direct Anthropic'),('agy','Antigravity · Low and High'),('build','Grok Build')]:
        models=[m for m in payload['models'] if m['source']==source]
        if not models:
            continue
        zh_label = {'paper': '论文中的 OpenRouter', 'router': '本次 OpenRouter 复现', 'direct': '直连 Anthropic',
                    'agy': 'Antigravity · 低和高推理强度'}.get(source, label)
        coverage.append(f'<tr><td data-zh="{zh_label}">{label}</td><td>{len(models)}</td>'
                        f'<td>{sum(m["done"] for m in models):,}</td><td>{sum(m["valid"] for m in models):,}</td></tr>')
    return page.replace('__COVERAGE__',''.join(coverage)).replace('__SHARED__', str(payload['counts'].get('sharedPrompts',143)))


def opus_slot_values(payload: dict[str, Any]) -> dict[str, str]:
    """The Opus denominators on the Methods page, from the current runs: CP on the full schedule and on
    the prompts every Opus run shares, and the silent-change pairs behind the reproduction chart."""
    models = {m["key"]: m for m in payload["models"]}
    paper, copilot, d = models["opus"], models["opus_live"], payload["router"]["direct"]
    n = d["matched"]
    shared = [d["paper"], d["copilot"], d["router"], d["cp"]]
    rows = [
        f'<tr><td data-zh="计划 {paper["done"]} 题">{paper["done"]} scheduled</td><td>{paper["cp"]}/{paper["done"]}</td><td>{copilot["cp"]}/{copilot["done"]}</td><td>—</td><td>—</td></tr>',
        f'<tr><td data-zh="共同测试 {n} 题">{n} shared</td>' + "".join(f"<td>{k}/{n}</td>" for k in shared) + "</tr>",
    ]
    pairs = {p["source"]: p["cells"]["Overall"] for p in payload["paperPairs"] if p["paperKey"] == "opus"}

    def silent(cell: dict[str, int], side: str) -> int:
        return sum(cell.get(f"{side}_{k}", 0) for k in ("cp", "ot", "hs"))

    names = {"Copilot": "the Copilot comparison", "OpenRouter": "the OpenRouter comparison", "Direct Anthropic": "the direct Anthropic comparison"}
    parts = [f"{names[src]} is {silent(c, 'paper')}/{c['n']} published versus {silent(c, 'live')}/{c['n']} reproduced"
             for src, c in pairs.items()]
    return {
        "opus_rows": "\n".join(rows),
        "opus_silent": "; ".join(parts),
        "opus_silent_zh": "；".join(
            f"{'直连 Anthropic' if src == 'Direct Anthropic' else src}：论文为 {silent(c, 'paper')}/{c['n']}，复现为 {silent(c, 'live')}/{c['n']}"
            for src, c in pairs.items()
        ),
        "opus_cp_rates_zh": "、".join(f"{100 * k / n:.1f}%" for k in shared),
        "opus_shared": str(n),
        "opus_cp_rates": ", ".join(f"{100 * k / n:.1f}%" for k in shared[:-1]) + f" and {100 * shared[-1] / n:.1f}%",
    }


def judge_slot_values(payload: dict[str, Any]) -> dict[str, str]:
    """Judge 3.2 figures for the Methods page: the gap breakdown plus the panel's missing and
    ambiguous judgments. Both must describe the same resolved answers."""
    values = judge_gap_values(json.loads((BASE_DIR / "data/judge-gap.json").read_text(encoding="utf-8")))
    routes = payload["experiments"]["judge"]["routes"]
    totals = {k: sum(r[k] for r in routes) for k in ("n", "missing", "ambiguous")}
    if f"{totals['n']:,}" != values["n"]:
        raise ValueError("data/judge-gap.json and the Judge 3.2 comparison cover different answers")
    return values | {
        "missing": f"{totals['missing']:,}",
        "ambiguous": f"{totals['ambiguous']:,}",
        "usable": f"{sum(totals.values()):,}",
    }


def main() -> int:
    payload = build_payload()
    html = render_html(payload)
    (BASE_DIR/'methods.html').write_text(render_methods(payload),encoding='utf-8')
    OUTPUT_HTML.write_text(html, encoding="utf-8")
    c = payload["counts"]
    print(
        f"Wrote {OUTPUT_HTML} ({len(html):,} bytes) | "
        f"{c['totalModels']} models ({c['goModels']} Go: {c['goComplete']} full + {c['goPartial']} partial) | "
        f"{c['totalSessions']} sessions | {len(payload['cases'])} verbatim case cards"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
