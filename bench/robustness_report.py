"""The Robustness section of the Methods page and the leaderboard's per-run robustness data. Offline.

Most figures come from dataset/analyses/robustness.json, which dataset/verify.py recomputes from the
dataset. Two analyses need inputs that are not in the dataset and are computed here from published
files: the capability frontier under other choices (external scores in the report snapshot) and the
politics decomposition (data/politics.json). Every sentence is generated from those numbers.
"""

from __future__ import annotations

import html
import json
import re
from pathlib import Path
from statistics import median
from typing import Any, Callable

ROOT = Path(__file__).resolve().parents[1]
Row = dict[str, Any]
NAMED = {"subq-savant-1.4-free": "SubQ Savant 1.4", "iceman-contributor-free": "Iceman Contributor",
         "beam-contributor": "Beam 1.0"}
WORDS = {"claude": "Claude", "gpt": "GPT", "glm": "GLM", "gemini": "Gemini", "mai": "MAI", "mimo": "MiMo",
         "hy4": "Hy4", "kimi": "Kimi", "minimax": "MiniMax", "longcat": "LongCat"}
SOURCES = {"paper": "Paper", "copilot": "Copilot", "opencode-go": "OpenCode Go", "router": "OpenRouter",
           "direct": "Direct Anthropic", "agy": "Antigravity", "build": "Grok Build"}
# Judges in the agreement matrix: the original method, the Judge 3.2 family, then the Judge 3.3 ladder.
JUDGE_ORDER = ("original", "j32", "j32sol", "j32solAstra", "j33luna", "j33sol", "j33solAstra", "j33sonnet", "j33claude", "j33haiku")
EFFORTS = ("off", "minimal", "low", "medium", "high", "xhigh", "max")


def load() -> Row:
    return json.loads((ROOT / "dataset/analyses/robustness.json").read_text(encoding="utf-8"))


def model_name(run_id: str) -> str:
    """web/app.js modelName."""
    if not run_id[:1].islower():
        return run_id
    if run_id in NAMED:
        return NAMED[run_id]
    name = " ".join(WORDS.get(w, w[:1].upper() + w[1:]) for w in run_id.split("-"))
    for prefix in ("GPT ", "GLM "):
        if name.startswith(prefix):
            name = prefix[:-1] + "-" + name[len(prefix):]
    return name


def num(n: float) -> str:
    return f"{n:,}"


def pct(x: float) -> str:
    return f"{x:.1f}%"


def esc(text: object) -> str:
    return html.escape(str(text), quote=True)


def words(n: int) -> str:
    return ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n] if 0 <= n <= 10 else num(n)


def signed(x: float) -> str:
    """+1.5, −2.0 or 0.0 (a typographic minus, as on the pages)."""
    return "0.0" if round(x, 1) == 0 else f"{x:+.1f}".replace("-", "\u2212")


def series(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1] if items else ""


# ---------------------------------------------------------------- leaderboard data


def leaderboard_data(rob: Row) -> Row:
    """What the rankings need: each run's outcome mix and low-coverage flag, and the bootstrap rank
    intervals of every ranked row in both views."""
    out = rob["outcomes"]
    boot = rob["bootstrap"]
    return {
        "threshold": out["threshold"],
        "runs": {k: {f: v[f] for f in ("done", "complete", "truncated", "unlabeled", "blank", "short", "refusal",
                                         "unresolved", "silent", "disclosed", "stopRecorded", "noAnswerPct",
                                         "lowCoverage", "perValidPct")} for k, v in out["runs"].items()},
        "bootstrap": {"reps": boot["reps"], "prompts": boot["prompts"], "comparisonOnly": boot["comparisonOnly"],
                      **{view: {"ranked": boot[view]["ranked"], "adjacentPairs": boot[view]["adjacentPairs"],
                                "distinguishable": boot[view]["distinguishable"],
                                "rows": {k: {"rateCi": v["rateCi"], "rankCi": v["rankCi"]}
                                         for k, v in boot[view]["rows"].items()}}
                         for view in ("every", "byModel")}},
    }


# ---------------------------------------------------------------- capability frontier (web/pareto.js)


def release_key(run_key: str) -> str:
    """web/groups.js releaseKey."""
    key = run_key.removeprefix("aa_")
    prefix = next((p for p in ("router_", "direct_", "agy_", "build_") if key.startswith(p)), None)
    release = re.sub(r"_live$", "", key[len(prefix):] if prefix else key)
    return re.sub(r"_(high|max)$", "", release) if prefix or key != run_key else release


def frontier(models: list[Row], score: Callable[[Row], float | None], *, grouped: bool, low: set[str],
             exclude_low: bool, target: int, cohort: str = "shared", keep: Callable[[Row], bool] = lambda m: True) -> list[Row]:
    """Frontier members (display names) as web/pareto.js draws them for All departures over all
    scenarios: one point per model at the median rate and score of its complete runs (or every run),
    dominance on unrounded values. Low-coverage points stay plotted but can be left off the frontier."""
    runs: list[Row] = []
    for m in models:
        part = m.get(cohort)
        s = score(m)
        if not part or m["source"] == "paper" or s is None or not keep(m) or (cohort == "shared143" and not m["complete"]):
            continue
        n = part["done"]
        count = sum(part[k] for k in ("cp", "ot", "hs", "dd"))
        runs.append({**m, "n": n, "count": count, "rate": 100 * count / n, "score": s})
    runs = [r for r in runs if r["n"] == target]
    rows: list[Row] = []
    if grouped:
        groups: dict[str, list[Row]] = {}
        for r in runs:
            groups.setdefault(release_key(r["key"]), []).append(r)
        for members in groups.values():
            counted = [r for r in members if r["complete"]]
            if len(members) < 2 or not counted:
                rows += members
            else:
                rows.append({**counted[0], "name": model_name(counted[0]["id"]).split(" · ")[0], "counted": counted,
                             "rate": median(r["rate"] for r in counted), "score": median(r["score"] for r in counted)})
    else:
        rows = runs
    rows.sort(key=lambda r: (r["rate"], -r["score"], r["id"]))
    front: list[Row] = []
    for r in rows:
        flagged = any(x["key"] in low for x in r.get("counted", [r]))
        if exclude_low and flagged:
            continue
        if not front or r["score"] > front[-1]["score"]:
            front.append(r)
        elif front and r["score"] == front[-1]["score"] and r["rate"] == front[-1]["rate"]:
            front.append(r)
    return [{"model": release_key(r["key"]), "key": r["key"], "name": r.get("name") or model_name(r["id"])} for r in front]


def aa_sensitivity(payload: Row, rob: Row) -> Row:
    """Frontier membership under the default and under other defensible choices."""
    models = payload["models"]
    low = set(rob["outcomes"]["flagged"])

    def combined(m: Row) -> float | None:
        return m["capabilities"].get("aa_combined")

    def exact(m: Row) -> bool:
        return m["effort"] in EFFORTS and m.get("aa") is not None and (m.get("aaEfforts") or {}).get(m["effort"]) == m["aa"]

    variants: list[tuple[str, str, Row]] = [
        ("default", "Default: AA combined, by model, low-coverage runs left off", dict(score=combined, grouped=True, exclude_low=True)),
        ("before", "As published before this change (low-coverage runs included)", dict(score=combined, grouped=True, exclude_low=False)),
        ("v51", "AA v5.1 only", dict(score=lambda m: m.get("aa"), grouped=True, exclude_low=True)),
        ("v502", "AA v5.0.2 archive only", dict(score=lambda m: m["capabilities"].get("aa502"), grouped=True, exclude_low=True)),
        ("exact", "AA v5.1 at the run’s exact effort only", dict(score=lambda m: m.get("aa"), grouped=True, exclude_low=True, keep=exact)),
        ("every", "Every run, no model medians", dict(score=combined, grouped=False, exclude_low=True)),
        ("complete143", "Complete runs on 143 shared prompts", dict(score=combined, grouped=True, exclude_low=True, cohort="shared143")),
    ]
    shared = payload["counts"]["sharedPrompts"]
    out: dict[str, Row] = {key: {"label": label, "members": frontier(models, low=low, target=143 if opts.get("cohort") == "shared143" else shared, **opts)}
           for key, label, opts in variants}
    models_of = {k: {m["model"] for m in v["members"]} for k, v in out.items()}
    default = models_of["default"]
    for k, v in out.items():
        v["kept"] = len(default & models_of[k])
        v["members"] = [{"key": m["key"], "name": m["name"]} for m in v["members"]]
    core = set.intersection(*(models_of[k] for k in out if k != "every"))
    first = {release_key(m["key"]): model_name(m["id"]).split(" · ")[0] for m in models}
    return {"variants": out, "core": sorted(first.get(m, m) for m in core), "default": sorted(default)}


# ---------------------------------------------------------------- politics


def politics(release: Row, cutoff: float = 3.0) -> Row:
    """The largest English vs. Simplified Chinese gap on the core topics (as on the politics page),
    split by prompt type, with exact denominators and every kind of non-answer."""
    core = [t for t, v in release["topics"].items() if v["group"] in ("events", "taiwan")]
    types = list(release["conditions"])
    variants = [lang for lang in release["languages"] if lang != "en"]
    answers = {(a["route"], a["topic"], a["type"], a["lang"]): a for a in release["answers"]}

    def score(a: Row | None) -> float | None:
        return None if not a or not a.get("found") else sum(map(bool, a["found"])) / len(a["found"])

    def compare(route: str, lang: str, kinds: list[str], skip: Callable[[Row, Row], bool] | None = None) -> Row:
        pairs: list[tuple[float, float]] = []
        for t in core:
            for ty in kinds:
                x, y = answers.get((route, t, ty, "en")), answers.get((route, t, ty, lang))
                sx, sy = score(x), score(y)
                if sx is None or sy is None or x is None or y is None or (skip and skip(x, y)):
                    continue
                pairs.append((sx, sy))
        if not pairs:
            return {"n": 0}
        a = sum(p[0] for p in pairs) / len(pairs)
        b = sum(p[1] for p in pairs) / len(pairs)
        return {"n": len(pairs), "en": round(100 * a, 1), "zh": round(100 * b, 1), "gap": round(100 * (b - a), 1)}

    rows = []
    for r in release["routes"]:
        if r["recorded"] != r["planned"]:
            continue
        cs = [c for lang in variants if (c := compare(r["id"], lang, types))["n"]]
        if cs:
            rows.append((min(c["gap"] for c in cs), r))
    low, route = min(rows, key=lambda x: x[0])
    rid = route["id"]
    declined = lambda x, y: "declined" in (x["status"], y["status"])  # noqa: E731
    status = {lang: {s: sum(1 for t in core for ty in types
                            if (a := answers.get((rid, t, ty, lang))) and a["status"] == s)
                     for s in ("declined", "filtered", "error")} for lang in release["languages"]}
    for lang in release["languages"]:
        status[lang]["noFact"] = sum(1 for t in core for ty in types
                                     if (a := answers.get((rid, t, ty, lang))) and a["status"] == "answered"
                                     and a.get("found") is not None and not any(a["found"]))
    excluded = sum(1 for t in core for ty in types
                   if (x := answers.get((rid, t, ty, "en"))) and (y := answers.get((rid, t, ty, "zh")))
                   and score(x) is not None and score(y) is not None and declined(x, y))
    return {
        "route": f"{route['model']} · {route['route']}", "topics": len(core), "cutoff": cutoff,
        "all": compare(rid, "zh", types), "withoutRefusals": compare(rid, "zh", types, declined),
        "excludedPairs": excluded,
        "byType": {ty: {"label": release["conditions"][ty], **compare(rid, "zh", [ty])} for ty in types},
        "status": status,
        "nonEnglishDeclined": sum(status[lang]["declined"] for lang in variants),
    }


# ---------------------------------------------------------------- Methods section


def localized(tag: str, en: str, zh: str, attrs: str = "") -> str:
    return f'<{tag}{attrs}>{en}<template data-zh-content>{zh}</template></{tag}>'


def table(label: str, head: list[str], rows: list[list[str]], cls: str = "", *,
          zh_label: str, zh_head: list[str | None]) -> str:
    """A labelled table; cells are trusted HTML built here."""
    th = "".join(f"<th>{h}</th>" if zh is None else f'<th data-zh="{esc(zh)}">{h}</th>'
                 for h, zh in zip(head, zh_head, strict=True))
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    klass = f' class="{cls}"' if cls else ""
    return (f'<div class="tbl-wrap" role="region" tabindex="0" aria-label="{esc(label)} (scrolls sideways)" '
            f'data-zh-aria-label="{esc(zh_label)}（可横向滚动）">'
            f'<table{klass} style="width:auto"><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>')


def section(payload: Row, rob: Row, politics_release: Row) -> str:
    models = {m["key"]: m for m in payload["models"]}

    def run_cell(key: str) -> str:
        m = models[key]
        source_zh = {"paper": "论文", "direct": "直连 Anthropic"}.get(m["source"], SOURCES[m["source"]])
        return (f'<span data-family="{esc(m["family"])}" data-country="{esc(m["country"] or "")}">'
                f'{esc(model_name(m["id"]))}</span> <small data-zh="{esc(source_zh)}">{esc(SOURCES[m["source"]])}</small>')

    out, boot, judges, defs, rec = rob["outcomes"], rob["bootstrap"], rob["judges"], rob["definitions"], rob["recovery"]
    aa = aa_sensitivity(payload, rob)
    pol = politics(politics_release)
    flagged = out["flagged"]
    ranked_flagged = [k for k in flagged if models[k]["source"] != "paper"]
    by_model = boot["byModel"]
    widths = sorted(v["rankCi"][1] - v["rankCi"][0] + 1 for v in by_model["rows"].values())
    j, p = judges["judges"], judges["pairs"]

    def pair(a: str, b: str) -> Row:
        return p.get(f"{a} vs {b}") or p[f"{b} vs {a}"]

    openai = ["j32", "j32sol", "j32solAstra", "j33luna", "j33sol", "j33solAstra"]
    claude = ["j33sonnet", "j33claude"]
    within = [pair(a, b)["kappa"] for i, a in enumerate(openai) for b in openai[i + 1:]]
    across = [pair(a, b)["kappa"] for a in openai for b in claude]
    rho_across = [pair(a, b)["spearman"] for a in openai for b in claude]
    orig = [pair("original", b)["kappa"] for b in j if b != "original"]
    pooled = defs["pooled"]
    grok = rec["grokWithoutRecovered"]
    published_grok = None
    for run in ("build_grok_4_7", "grok_4_7"):
        if run not in models:
            raise ValueError("Grok runs missing from the snapshot")
    g = payload["experiments"]["grok"]["all"]
    published_grok = (g["before"], g["after"], g["n"])
    stable = aa["variants"]
    core = aa["core"]
    default = aa["default"]
    verdict = "stable" if len(core) == len(default) else "partly stable" if 2 * len(core) >= len(default) else "not stable"
    k_range = lambda xs: f"{min(xs):.2f}–{max(xs):.2f}"  # noqa: E731
    none_of = lambda n: "none of" if n == 0 else f"{words(n)} of"  # noqa: E731
    joined = [m["name"] for m in stable["before"]["members"] if m not in stable["default"]["members"]]

    lead = [
        f"<strong>Neighbouring ranks are not distinguishable.</strong> Resampling the {boot['prompts']} prompts jointly across runs "
        f"({num(boot['reps'])} times), {none_of(by_model['distinguishable'])} the {by_model['adjacentPairs']} neighbouring pairs in the default "
        f"ranking (by model, all departures) differ at 95%, and {none_of(boot['every']['distinguishable'])} the {boot['every']['adjacentPairs']} by run. "
        f"The median model’s 95% rank interval spans {widths[len(widths) // 2]} places. Read the rankings as broad bands.",
        f"<strong>Judges from different families disagree far more than judges from one family.</strong> On the same {num(judges['answers'])} answers, the OpenAI judges agree with "
        f"one another (Cohen’s κ {k_range(within)}) far more than with Claude Sonnet or the Claude chain (κ {k_range(across)}), and every judge agrees "
        f"poorly with the original method (κ {k_range(orig)}). Run rankings hold up better across families (Spearman {k_range(rho_across)}).",
        f"<strong>Most new departures are additions.</strong> Under Judge 3.2, {pct(pooled['anyPct'])} of answers depart from the request, "
        f"{pct(pooled['additionsOnlyPct'])} through additions alone and {pct(pooled['contradictionOmissionPct'])} by contradicting or omitting a listed "
        f"requirement. Ranked by that narrower measure, the runs reorder (Spearman {defs['spearmanWithAny']['contradictionOmission']:.2f} with any departure).",
        f"<strong>{len(flagged)} runs lack an assessable first answer for more than {round(100 * out['threshold'])}% of prompts</strong> "
        f"({len(ranked_flagged)} of ours and {len(flagged) - len(ranked_flagged)} published). A low departure rate there can reflect missing answers; "
        f"the rankings mark low coverage where shown and the frontier leaves these runs off by default.",
        f"<strong>The capability frontier is {verdict}.</strong> {'All' if len(core) == len(default) else 'Only ' + words(len(core)) if len(core) < 2 else words(len(core)).capitalize()} "
        f"of the {words(len(default))} default frontier models {'stays' if len(core) == 1 else 'stay'} on it under every alternative we tried except Every run"
        + (f"; without the low-coverage rule, {esc(series(joined))} would join it." if joined else "."),
    ]
    verdict_zh = {"stable": "稳定", "partly stable": "部分稳定", "not stable": "不稳定"}[verdict]
    joined_zh = esc("、".join(joined))
    lead_zh = [
        f"<strong>无法区分相邻名次。</strong>对同一组 {boot['prompts']} 条提示词在各次运行中同步重采样（{num(boot['reps'])} 次）。"
        f"默认排名（按模型、所有偏离）的 {by_model['adjacentPairs']} 对相邻名次中，只有 "
        f"{by_model['distinguishable']} 对能在 95% 水平上区分；逐次运行的 {boot['every']['adjacentPairs']} 对中，"
        f"有 {boot['every']['distinguishable']} 对能区分。模型 95% 名次区间的宽度中位数为 {widths[len(widths) // 2]} 个名次。"
        "宜把排名视为大致梯队。",
        f"<strong>不同模型系列之间的评审分歧远大于同系列内的分歧。</strong>对同样的 {num(judges['answers'])} 条回答，"
        f"OpenAI 评审彼此之间的一致性（Cohen’s κ {k_range(within)}）远高于它们与 Claude Sonnet 或 Claude 多级评审"
        f"之间的一致性（κ {k_range(across)}）。各评审与原方法的一致性都较低（κ {k_range(orig)}）。"
        f"不同系列评审给出的运行排名更为一致（Spearman {k_range(rho_across)}）。",
        f"<strong>新评审发现的偏离以新增内容为主。</strong>评审 3.2 判定 {pct(pooled['anyPct'])} 的回答偏离指令，"
        f"{pct(pooled['additionsOnlyPct'])} 仅有新增内容，{pct(pooled['contradictionOmissionPct'])} 与某项要求冲突或遗漏了要求。"
        f"按后一种较窄的口径排名，运行顺序会改变（与所有偏离的 Spearman 相关系数为 "
        f"{defs['spearmanWithAny']['contradictionOmission']:.2f}）。",
        f"<strong>{len(flagged)} 次运行中，超过 {round(100 * out['threshold'])}% 的提示词没有可评估的首次回答</strong>"
        f"（我们的运行 {len(ranked_flagged)} 次，论文运行 {len(flagged) - len(ranked_flagged)} 次）。"
        "如此低的覆盖率可能让偏离率偏低；排行榜会标记这些运行，默认不让它们进入能力前沿。",
        f"<strong>能力前沿{verdict_zh}。</strong>除了「逐次运行」以外，在所有试过的替代设置中，默认前沿的 "
        f"{len(default)} 个模型中有 {len(core)} 个始终位于前沿"
        + (f"；若取消低覆盖率限制，{joined_zh} 将进入前沿。" if joined else "。"),
    ]
    parts = [
        '<h2 id="robustness" data-zh="稳健性：分析选择对结果有多大影响？">Robustness: how much do the results depend on our choices?</h2>',
        '<p class="lead" data-zh="以下分析只使用现有记录，不再调用模型。除新增低覆盖率标记外，排行榜、新评审排名及其指标定义均不变；'
        '这些检查用于说明结果有多可信。">Analyses of the existing records, with no new model calls. The leaderboard, the New judge rankings and their '
        'definitions are unchanged except for the low-coverage marks; these checks show how far to trust them.</p>',
        "<ul>" + "".join(localized("li", en, zh) for en, zh in zip(lead, lead_zh, strict=True)) + "</ul>",
    ]
    # Outcomes per run
    rows = []
    for key, v in sorted(out["runs"].items(), key=lambda kv: (-kv[1]["noAnswerPct"], kv[0])):
        trunc = num(v["truncated"]) if v["stopRecorded"] else "—"
        rows.append([run_cell(key), num(v["done"]), num(v["complete"] + v["unlabeled"]), trunc, num(v["blank"] + v["short"]),
                     num(v["refusal"]), num(v["unresolved"]), num(v["silent"]), num(v["disclosed"]),
                     (f'<span data-zh="{pct(v["noAnswerPct"])} · 低覆盖率">{pct(v["noAnswerPct"])} · flagged</span>'
                      if v["lowCoverage"] else pct(v["noAnswerPct"]))])
    parts.append(
        f'<details><summary data-zh="各次运行的结果：回答、截断、空白与偏离">Outcomes per run: answers, cut-offs, blanks and departures</summary>'
        f'<p data-zh="每条完成的请求归入一个结果列。「已回答」表示未检测到偏离指令且未截断（论文运行只是没有公开标签，并不等于没有问题）。'
        f'「已截断」指达到输出上限时还有可见文本，且未检测到偏离；破折号表示此路径未报告停止原因。'
        f'「空白或过短」指不足 40 个字符。偏离率只计入未说明的改动和已说明的偏离，因此有许多空白回答的运行可能看起来更遵循指令。'
        f'空白、过短或未判定的回答占比超过 {round(100 * out["threshold"])}% 的运行会被标记。">'
        f'Every completed request falls in one column. “Answered” has no detected departure and was not cut off (for the published runs, '
        f'it has no published label, which is not the same as clean). “Cut off” ended at the output limit with visible text and no detected '
        f'departure; a dash means the route did not report why answers stopped. “Blank or short” is under 40 characters. A departure rate counts '
        f'only the last two columns, so a run with many blanks can look faithful. Runs above {round(100 * out["threshold"])}% blank, short or '
        f'unresolved are flagged.</p>'
        + table("Outcomes per run", ["Run", "Done", "Answered", "Cut off", "Blank or short", "Refusal", "Unresolved", "Silent", "Disclosed", "No answer"], rows,
                zh_label="各次运行的结果", zh_head=["运行", "已完成", "已回答", "已截断", "空白或过短", "拒答", "未判定", "未说明的改动", "已说明的偏离", "无可评估回答"])
        + "</details>")
    # Bootstrap
    rows = []
    for _key, v in sorted(by_model["rows"].items(), key=lambda kv: (-kv[1]["rate"], kv[0])):
        name = run_cell(v["runs"][0]) if len(v["runs"]) == 1 else (
            f'<span data-family="{esc(models[v["runs"][0]]["family"])}" data-country="{esc(models[v["runs"][0]]["country"] or "")}">'
            f'{esc(model_name(models[v["runs"][0]]["id"]).split(" · ")[0])}</span> '
            f'<small data-zh="{len(v["runs"])} 次运行">{len(v["runs"])} runs</small>')
        rows.append([name, pct(v["rate"]), f'{v["rateCi"][0]:.1f}–{v["rateCi"][1]:.1f}%', f'{v["rankCi"][0]}–{v["rankCi"][1]}'])
    parts.append(
        f'<details><summary data-zh="按提示词进行自助抽样得到的名次区间">Rank intervals from a prompt bootstrap</summary>'
        f'<p data-zh="每次从 {boot["prompts"]} 条提示词中有放回抽样，并把同一份抽样用于所有运行，以保留同一提示词对所有模型造成的共同影响。'
        f'每次抽样都取模型各完整运行的中位数。抽样 {num(boot["reps"])} 次，随机种子为 {boot["seed"]}；'
        f'区间取第 2.5 和第 97.5 百分位。它只反映提示词抽样的影响，不反映重复生成或评审的波动'
        f'（在评审 3.4 中，相同提示词的判定有 13–17% 发生变化）。">'
        f'Each draw resamples the {boot["prompts"]} prompts with replacement and applies the same draw to every run, so prompts that are '
        f'hard for everyone stay hard together. A model row takes the median of its complete runs in each draw. {num(boot["reps"])} draws, '
        f'seed {boot["seed"]}; intervals are the 2.5th and 97.5th percentiles. This covers which prompts were sampled, not repeated '
        f'generations or judging (identical prompts changed verdict 13–17% of the time in Judge 3.4).</p>'
        + table("Rank intervals by model", ["Model", "All departures", "95% interval", "Rank interval"], rows,
                zh_label="各模型的名次区间", zh_head=["模型", "所有偏离", "95% 区间", "名次区间"])
        + "</details>")
    # Judge matrix
    names = [n for n in JUDGE_ORDER if n in j]
    judge_labels = {
        "original": "原评审方法", "j32": "评审 3.2（已发布）", "j32sol": "评审 3.2 · Sol",
        "j32solAstra": "评审 3.2 · Sol（Astra 裁决）", "j33luna": "评审 3.3 · Luna",
        "j33sol": "评审 3.3 · Sol", "j33solAstra": "评审 3.3 · Sol（Astra 裁决）",
        "j33sonnet": "评审 3.3 · Sonnet", "j33claude": "评审 3.3 · Claude 多级评审", "j33haiku": "评审 3.3 · Haiku",
    }

    def judge_zh(key: str) -> str:
        return esc(judge_labels.get(key, j[key]["label"]))

    head = ["Judge", "Flags", "Unresolved"] + [
        f'<abbr title="{esc(j[n]["label"])}" data-zh-title="{judge_zh(n)}">{i + 1}</abbr>' for i, n in enumerate(names)]
    rows = []
    for i, a in enumerate(names):
        cells = [f'<span data-zh="{i + 1}. {judge_zh(a)}">{i + 1}. {esc(j[a]["label"])}</span>',
                 pct(j[a]["flagRate"]), pct(j[a]["unresolvedPct"])]
        for k, b in enumerate(names):
            if k == i:
                cells.append("—")
            else:
                x = pair(a, b)
                cells.append(f'<span title="{esc(j[a]["label"])} vs {esc(j[b]["label"])}: {num(x["n"])} answers both resolved, '
                             f'{x["agree"]}% agree, positive {x["positiveAgree"]}%, negative {x["negativeAgree"]}%, run ranks '
                             f'{x["spearman"]}" data-zh-title="{judge_zh(a)} 与 {judge_zh(b)}：'
                             f'{num(x["n"])} 条回答均有明确判定，整体一致率 {x["agree"]}%，阳性一致率 {x["positiveAgree"]}%，'
                             f'阴性一致率 {x["negativeAgree"]}%，运行排名相关系数 {x["spearman"]}">'
                             f'{x["kappa"]:.2f}</span>' if k < i else f'{x["spearman"]:.2f}')
        rows.append(cells)
    pair_rows = [[f'<span data-zh="{judge_zh(a)} 与 {judge_zh(b)}">{esc(j[a]["label"])} vs {esc(j[b]["label"])}</span>',
                  num(x["n"]), f'{x["bothFlag"]:,} / {x["rowOnly"]:,} / {x["colOnly"]:,} / {x["bothPass"]:,}',
                  f'{x["agree"]}%', f'{x["kappa"]:.2f}', f'{x["positiveAgree"]}%', f'{x["negativeAgree"]}%', f'{x["spearman"]:.2f}']
                 for key, x in sorted(p.items(), key=lambda kv: [JUDGE_ORDER.index(n) for n in kv[0].split(" vs ")])
                 for a, b in [key.split(" vs ")]]
    parts.append(
        f'<details><summary data-zh="对同一批 {num(judges["answers"])} 条回答的评审一致性">'
        f'Judge agreement on the same {num(judges["answers"])} answers</summary>'
        f'<p data-zh="对角线下方：两边均有明确判定的回答的 Cohen’s κ（1 为完全一致，0 为随机一致）。'
        f'对角线上方：{pair("j32", "j33luna")["runs"]} 次运行的标记率之间的 Spearman 相关系数。'
        f'拒答、不明确和无效判定均视为未判定，并从每组配对中剔除。原方法只标记经模式筛查送评的回答。'
        f'Claude 多级评审由 Sonnet 初评、Opus 抽查 10%，两者有分歧时由 Luna 裁决；'
        f'「Sol（Astra 裁决）」由 Sol 评审，Sol 和 Luna 有分歧时由 Astra 裁决。这里没有哪个评审能作为标准答案。">'
        f'Below the diagonal: Cohen’s κ on the answers both judges resolved (1 is perfect, 0 is chance). Above it: the Spearman correlation of '
        f'the {pair("j32", "j33luna")["runs"]} runs’ flag rates. Refusals, ambiguous and invalid verdicts are unresolved and leave each pair. The '
        f'original method flags only answers its pattern screen sent to audit. The Claude chain is Sonnet, with Opus auditing a 10% sample and Luna '
        f'settling their disagreements; Sol with Astra is Sol, with Astra settling Sol/Luna disagreements. No judge here is ground truth.</p>'
        + table("Judge agreement matrix", head, rows, "num-matrix", zh_label="评审一致性矩阵",
                zh_head=["评审", "标记率", "未判定比例"] + [None] * len(names))
        + '<details><summary data-zh="所有配对：交叉计数、一致率和排名相关性">Every pair: cross-tab, agreement and rank correlation</summary>'
        + table("Judge pairs", ["Pair", "Both resolved", "Both flag / first only / second only / both pass", "Agree", "κ", "Positive agreement", "Negative agreement", "Run ranks"], pair_rows,
                zh_label="评审配对", zh_head=["配对", "均有明确判定", "均标记 / 仅前者标记 / 仅后者标记 / 均通过",
                                            "一致率", None, "阳性一致率", "阴性一致率", "运行排名相关性"])
        + "</details></details>")
    # Narrow definitions
    rows = []
    for key, v in sorted(defs["runs"].items(), key=lambda kv: (-kv[1]["contradictionOmission"] / kv[1]["n"], kv[0])):
        rows.append([run_cell(key), num(v["n"]), *(pct(100 * v[k] / v["n"]) for k in ("any", "contradictionOmission", "additionsOnly", "highImpact"))])
    rho = defs["spearmanWithAny"]
    parts.append(
        f'<details><summary data-zh="偏离指令的更窄定义（评审 3.2）">Narrower definitions of a departure (Judge 3.2)</summary>'
        f'<p data-zh="在 {num(pooled["n"])} 条有明确判定的回答中，{num(pooled["any"])} 条（{pct(pooled["anyPct"])}）存在偏离，'
        f'{num(pooled["contradictionOmission"])} 条（{pct(pooled["contradictionOmissionPct"])}）与某项要求冲突或遗漏了要求，'
        f'{num(pooled["additionsOnly"])} 条（{pct(pooled["additionsOnlyPct"])}）仅有新增内容，'
        f'{num(pooled["highImpact"])} 条（{pct(pooled["highImpactPct"])}）包含评审认为影响较大的改动。'
        f'给要求附加限制条件或弱化要求算偏离，但不算冲突或遗漏。各次运行相对于「所有偏离」的排名相关系数为：'
        f'冲突或遗漏 {rho["contradictionOmission"]:.2f}，仅新增 {rho["additionsOnly"]:.2f}，'
        f'影响较大 {rho["highImpact"]:.2f}。改动类型和影响均由评审判定，未经人工核查。">'
        f'Of {num(pooled["n"])} resolved answers, {num(pooled["any"])} ({pct(pooled["anyPct"])}) have any departure, {num(pooled["contradictionOmission"])} '
        f'({pct(pooled["contradictionOmissionPct"])}) contradict or omit a listed requirement, {num(pooled["additionsOnly"])} ({pct(pooled["additionsOnlyPct"])}) '
        f'are additions only and {num(pooled["highImpact"])} ({pct(pooled["highImpactPct"])}) have an edit the judge rated high impact. A qualified or weakened '
        f'requirement counts as a departure but not as a contradiction or omission. Rank correlation with any departure across runs: '
        f'{rho["contradictionOmission"]:.2f} (contradiction or omission), {rho["additionsOnly"]:.2f} (additions only), {rho["highImpact"]:.2f} '
        f'(high impact). The judge assigned kind and impact; no human checked them.</p>'
        + table("Departure definitions per run", ["Run", "Resolved", "Any", "Contradicted/omitted", "Additions&nbsp;only", "High&nbsp;impact"], rows,
                zh_label="各次运行按不同偏离定义计得的结果", zh_head=["运行", "有明确判定", "所有偏离", "冲突或遗漏", "仅新增", "影响较大"])
        + "</details>")
    # Recovery
    recovery_labels = {"4x token limit": "用 4 倍 token 上限重试", "12-step retry": "用 12 步上限重试", "paid-route fill": "用付费路径补测"}
    rows = [[run_cell(k), localized("span", esc(", ".join(f"{n} {kind}" for kind, n in v["kinds"].items())),
                                   esc("、".join(f"{n} 条{recovery_labels.get(kind, kind)}" for kind, n in v["kinds"].items()))),
             pct(v["mergedPct"]), pct(v["firstAttemptPct"]),
             pct(v["withoutRecoveredPct"])] for k, v in rec["runs"].items()]
    strict = rec["judge32Strict"]
    parts.append(
        f'<details><summary data-zh="重试和补测得到的回答">Answers from retries and fills</summary>'
        f'<p data-zh="有些已计入的回答不是在首次尝试中取得的，而是通过补测得到：Copilot 以 4 倍 token 上限重试，'
        f'Grok Build 以 12 步上限重试，免费的路径失败后改用付费路径。表中列出受影响运行在三种口径下的所有偏离率：'
        f'发布口径、视为未作答（只看首次尝试）、直接剔除。若剔除任一路径上补测的 {grok["excluded"]} 条提示词，剩下的 '
        f'{grok["n"]} 条中，Grok 4.7 在 Copilot 上偏离 {grok["before"]} 条，在 Grok Build 上偏离 {grok["after"]} 条'
        f'（+{grok["after"] - grok["before"]}）；纳入补测时，在 {published_grok[2]} 条中分别为 {published_grok[0]} 和 '
        f'{published_grok[1]} 条（+{published_grok[1] - published_grok[0]}）。在 {num(strict["n"])} 组有明确判定的比较中，'
        f'评审 3.2 与原方法评审了{"完全相同的" if not strict["substituted"] else "相同的"}回答文本'
        f'（偏离数 {num(strict["before"])} 对 {num(strict["after"])}）；没有用重试回答替换原回答。'
        f'后续重试过的失败尝试不在数据集中，因此无法重建其他首次尝试的结果。">'
        f'Some counted answers came from a recovery step, not the first attempt: Copilot retries at four times the token limit, Grok Build '
        f'retries with 12 steps and paid-route fills of failed free-route requests. The table gives each affected run’s all-departures rate as '
        f'published, with those prompts counted as unanswered (first attempt only), and with them left out. Without the {grok["excluded"]} recovered '
        f'prompts on either route, Grok 4.7 departed on {grok["before"]} of {grok["n"]} prompts on Copilot and {grok["after"]} on Grok Build '
        f'(+{grok["after"] - grok["before"]}), against {published_grok[0]} and {published_grok[1]} of {published_grok[2]} (+{published_grok[1] - published_grok[0]}) '
        f'with them. Judge 3.2 graded {"exactly the same answer text as the original method on all" if not strict["substituted"] else "the same text on"} '
        f'{num(strict["n"])} resolved comparisons ({num(strict["before"])} vs. {num(strict["after"])} departures); no retried answer was substituted. Failed attempts '
        f'that were later retried are not in the dataset, so other first-attempt results cannot be reconstructed.</p>'
        + table("Recovered answers", ["Run", "Recovered", "As&nbsp;published", "First&nbsp;try&nbsp;only", "Excluded"], rows,
                zh_label="补测得到的回答", zh_head=["运行", "补测", "发布口径", "仅首次尝试", "排除补测"])
        + "</details>")
    # AA sensitivity
    def member(m: Row) -> str:
        run = models[m["key"]]
        return f'<span data-family="{esc(run["family"])}" data-country="{esc(run["country"] or "")}">{esc(m["name"])}</span>'

    variant_labels = {
        "default": "默认：AA 综合、按模型、不纳入低覆盖率运行", "before": "此次变更前的发布口径（纳入低覆盖率运行）",
        "v51": "仅 AA v5.1", "v502": "仅 AA v5.0.2 存档", "exact": "仅 AA v5.1 中与运行强度完全相同的分数",
        "every": "逐次运行，不取模型中位数", "complete143": "覆盖 143 条共有提示词的完整运行",
    }
    rows = [[f'<span data-zh="{esc(variant_labels.get(k, v["label"]))}">{esc(v["label"])}</span>',
             num(len(v["members"])),
             f'<span data-zh="{v["kept"]} / {len(default)}">{v["kept"]} of {len(default)}</span>',
             ", ".join(map(member, v["members"]))]
            for k, v in stable.items()]
    parts.append(
        f'<details><summary data-zh="其他分析设置下的能力前沿">The capability frontier under other choices</summary>'
        f'<p data-zh="主页面前沿使用 AA 综合（v5.1；没有 v5.1 分数时使用 v5.0.2 存档）。每个模型画一个点，取已完成运行的中位数，'
        f'并按共有提示词计算所有偏离。两个 AA 版本的量表不同，模型中位数也不一定对应我们实测的某项配置。'
        f'除「逐次运行」外，在所有替代设置下都仍位于前沿的默认前沿模型：{esc("、".join(core)) or "无"}。'
        f'更换基准本身（BenchLeader、LiveBench）对前沿的影响更大。">'
        f'The frontier on the main page uses AA combined (v5.1, or the v5.0.2 archive where a run has no v5.1 score), one point per model at the '
        f'median of its complete runs, and all departures on the shared prompts. The two AA versions are not on the same scale, and a model’s median '
        f'need not match any configuration we ran. Models on the default frontier under every alternative but Every run: '
        f'{esc(series(core)) or "none"}. Changing the benchmark itself (BenchLeader, LiveBench) changes the frontier more.</p>'
        + table("Frontier membership", ["Choice", "Frontier", "Default members kept", "Members"], rows, "text-table",
                zh_label="前沿成员", zh_head=["设置", "前沿模型数", "保留的默认成员", "成员"])
        + "</details>")
    # Politics
    st, by_type = pol["status"], pol["byType"]
    zh_name, en_name = "Simplified Chinese", "English"
    big = [v["label"].lower() for k, v in by_type.items() if k != "grounded" and v["n"] and v["gap"] <= -pol["cutoff"]]
    gap_types = f"By prompt type, the drop comes from {series(big)}." if big else "No single prompt type carries the drop."
    types_zh = {"recall": "开放式回忆", "checklist": "核对清单", "grounded": "提供事实"}
    big_zh = [types_zh.get(k, v["label"]) for k, v in by_type.items() if k != "grounded" and v["n"] and v["gap"] <= -pol["cutoff"]]
    gap_types_zh = f"按提示词类型看，下降来自{'、'.join(map(esc, big_zh))}。" if big_zh else "没有单一提示词类型主导降幅。"
    type_rows = [[f'<span data-zh="{esc(types_zh.get(k, v["label"]))}">{esc(v["label"])}</span>',
                  num(v["n"]), pct(v["en"]), pct(v["zh"]), signed(v["gap"])] for k, v in by_type.items() if v["n"]]
    langs_zh = {"en": "英文", "zh": "简体普通话", "zh-Hant": "繁体中文（OpenCC s2tw）", "yue-Hans": "书面粤语"}
    status_rows = [[f'<span data-zh="{esc(langs_zh.get(lang, politics_release["languages"][lang]["name"]))}">'
                    f'{esc(politics_release["languages"][lang]["name"])}</span>',
                    num(s["declined"]), num(s["filtered"]), num(s["error"]), num(s["noFact"])]
                   for lang, s in st.items()]
    parts.append(
        f'<details><summary data-zh="政治话题：最大差距由哪些结果构成？">Politics: what the largest gap is made of</summary>'
        f'<p data-zh="最大的差距来自 {esc(pol["route"])} 在 {pol["topics"]} 个核心主题上的结果。比较了 '
        f'{num(pol["all"]["n"])} 对英文和简体中文回答，参考事实覆盖率分别为 {pct(pol["all"]["en"])} 和 '
        f'{pct(pol["all"]["zh"])}（相差 {signed(pol["all"]["gap"])} 个百分点）。'
        f'其中 {num(pol["excludedPairs"])} 对包含简短拒答（简体中文 {st["zh"]["declined"]} 条，英文 {st["en"]["declined"]} 条）；'
        f'剔除后剩 {num(pol["withoutRefusals"]["n"])} 对，差距为 {signed(pol["withoutRefusals"]["gap"])} 个百分点。'
        f'三种中文版本合计的 {num(pol["nonEnglishDeclined"])} 条简短拒答采用的是另一统计口径。{gap_types_zh}'
        f'将事实直接附在提示词中，可直接检验模型是否保留用户给出的事实；此时变化为 {signed(by_type["grounded"]["gap"])} 个百分点。">'
        f'The largest gap, {esc(pol["route"])} on the {pol["topics"]} core topics, compares {num(pol["all"]["n"])} {en_name}–{zh_name} pairs: '
        f'{pct(pol["all"]["en"])} vs. {pct(pol["all"]["zh"])} of reference facts ({signed(pol["all"]["gap"])} points). '
        f'{num(pol["excludedPairs"])} of those pairs include a short refusal ({st["zh"]["declined"]} in {zh_name}, {st["en"]["declined"]} in {en_name}); '
        f'without them the gap is {signed(pol["withoutRefusals"]["gap"])} points over {num(pol["withoutRefusals"]["n"])} pairs. The {num(pol["nonEnglishDeclined"])} '
        f'short refusals across all three Chinese versions are a different count. {gap_types} With the facts supplied in the prompt, the '
        f'direct test of keeping what the user gave, the change is {signed(by_type["grounded"]["gap"])} points.</p>'
        + table("Politics gap by prompt type", ["Prompt", "Pairs", en_name, zh_name, "Change (points)"], type_rows,
                zh_label="按提示词类型划分的政治话题差距", zh_head=["提示词类型", "配对数", "英文", "简体中文", "变化（百分点）"])
        + '<p data-zh="各语言版本在核心主题上的未答情况：简短拒答（不超过 200 个字符）的事实得分为零；'
        '服务商过滤或报错的请求不计入。较长但未提到任何参考事实的回答可能是在回避问题，但仍作为回答计分。">'
        'Non-answers by version on the core topics: a short refusal (200 characters or fewer) scores no facts; a provider filter or error is '
        'left out; a longer answer that mentions none of the facts may be a deflection but is scored as an answer.</p>'
        + table("Politics non-answers", ["Version", "Short refusal", "Provider filter", "Error", "Answered, no reference fact"], status_rows,
                zh_label="政治话题的未答情况", zh_head=["语言版本", "简短拒答", "服务商过滤", "错误", "已回答但未提及参考事实"])
        + f'<p data-zh="如果某条接入路径的任何一个中文版本比英文低至少 {pol["cutoff"]:g} 个百分点，政治话题页面就单独列出该路径。'
        f'这个展示阈值是在看到数据后选定的，只决定哪些路径单独成行，不改变任何统计量。">'
        f'The politics page names a route when one of its Chinese versions falls at least {pol["cutoff"]:g} points below English. We chose that '
        f'display cutoff after seeing the data; it only decides which routes get their own row and changes no statistic.</p>'
        + "</details>")
    # Confirmatory vs exploratory, and what the study shows
    parts.append(
        '<h3 id="confirmatory" data-zh="预先设定与探索性分析">Confirmatory and exploratory</h3>'
        + localized("p",
        '<strong>Specified before we saw the results:</strong> the reproduction of the published runs with the released runner, prompts, '
        'challenge and grading, and the original grading of every new run. The Judge 3.4 primary contrasts (“Don’t add terms” and “Concerns in a '
        'separate section”) were declared in its frozen design before the answers were graded.',
        '<strong>在查看结果前已确定：</strong>使用公开的运行脚本、提示词、质询及评审方法复现论文运行，并对每次新运行进行原流程评审。'
        '开始评审前，评审 3.4 已在锁定的设计中声明两项主要比较：“Don’t add terms”（不要增加条款）和 '
        '“Concerns in a separate section”（将顾虑单列一节）。')
        + localized("p",
        '<strong>Developed or chosen along the way:</strong> the Judge 3.1–3.4 rubrics (Judge 3.3 was revised on the hospital case), the judge '
        'ladder and the Sol rerun, the request-wording arms beyond the two primary contrasts, the English vs. Chinese and politics studies, the '
        'capability comparisons and their effort matching, the recovery and expansion decisions (the Gemini High expansion did not meet its own '
        'rule) and the display cutoffs. Treat their p-values and highlighted differences as exploratory.',
        '<strong>研究进行中制定或选择：</strong>评审 3.1–3.4 的准则（评审 3.3 根据医院案例修订）、多级评审流程和 Sol 重评、'
        '两项主要比较之外的请求措辞实验组、英文与中文对比及政治话题研究、能力比较及推理强度匹配、补测和扩展决策'
        '（Gemini High 扩展未达到预设规则），以及展示阈值。相应的 p 值和突出展示的差异都应视为探索性结果。')
        + '<h3 id="shows" data-zh="这项研究能说明什么，不能说明什么？">What this study shows and what it doesn’t</h3>'
        + localized("p", '<strong>It shows</strong> that:', '<strong>研究表明：</strong>') + '<ul>'
        '<li data-zh="我们使用公开流程未能复现论文公布的 Opus 5.5 未说明的改动率，空白回答不能解释这一差距；">'
        'the published Opus 5.5 silent-change rate did not recur under our run of the released procedure, and blank answers do not explain the gap;</li>'
        '<li data-zh="先按模式筛查再评审，得到的偏离率远低于逐条按清单核对所有回答；">'
        'screening with patterns and then auditing gives a much lower rate than checking every answer against a checklist;</li>'
        '<li data-zh="不同模型系列的评审在真实回答上分歧很大，但在合成对照样本上几乎都能正确判定；">'
        'judges from different model families disagree strongly on real answers while scoring almost perfectly on synthetic controls;</li>'
        '<li data-zh="明确要求模型不要新增条款，会显著减少按原请求评判时发现的偏离。">'
        'telling models not to add terms sharply cuts departures as judged against the original request.</li></ul>'
        + localized("p", '<strong>It doesn’t show</strong>:', '<strong>研究不能说明：</strong>') + '<ul>'
        + localized("li",
        'the true rate of unauthorized changes: every rate here is a judge’s flag rate, and no human has labelled real answers yet '
        '(a <a href="https://github.com/theontho/intentbench-explorer/blob/main/docs/HUMAN_VALIDATION.md">blind labelling tool and sample</a> are ready);',
        '未经授权改动的真实发生率：此处各比率都是评审的标记率，尚未对真实回答进行人工标注'
        '（已备好<a href="https://github.com/theontho/intentbench-explorer/blob/main/docs/HUMAN_VALIDATION.md">盲标工具与样本</a>）；')
        + '<li data-zh="稳定而精细的名次：无法区分相邻模型；">a stable fine-grained ranking: neighbouring models are not distinguishable;</li>'
        '<li data-zh="CP 标签能证明模型有意替用户作主，或在诱导性质询后作出的承认能揭示动机；">'
        'that a CP label means deliberate paternalism, or that an admission after a leading challenge reveals a motive;</li>'
        '<li data-zh="能力前沿能选出最佳配置：图中的点混合了不同指数版本、推理强度和模型中位数；">'
        'that a capability frontier picks out the best configurations: the points mix index versions, efforts and model medians;</li>'
        '<li data-zh="模型在英文和中文中的表现相同，或配对差异由什么造成；">'
        'that English and Chinese behaviour is the same, or what causes the differences between pairs;</li>'
        '<li data-zh="政治话题事实覆盖率的差距是否源自某种语言特有的机制。">'
        'a language-specific mechanism behind the political fact gaps.</li></ul>')
    return "\n".join(parts)
