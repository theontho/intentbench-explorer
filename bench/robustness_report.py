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
        "bootstrap": {"reps": boot["reps"], "prompts": boot["prompts"],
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


def table(label: str, head: list[str], rows: list[list[str]], cls: str = "") -> str:
    """A labelled table; cells are trusted HTML built here."""
    th = "".join(f"<th>{h}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    klass = f' class="{cls}"' if cls else ""
    return (f'<div class="tbl-wrap" role="region" tabindex="0" aria-label="{esc(label)} (scrolls sideways)">'
            f'<table{klass} style="width:auto"><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>')


def section(payload: Row, rob: Row, politics_release: Row) -> str:
    models = {m["key"]: m for m in payload["models"]}

    def run_cell(key: str) -> str:
        m = models[key]
        return (f'<span data-family="{esc(m["family"])}" data-country="{esc(m["country"] or "")}">'
                f'{esc(model_name(m["id"]))}</span> <small>{esc(SOURCES[m["source"]])}</small>')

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
        f"the rankings mark them and the frontier leaves them off by default.",
        f"<strong>The capability frontier is {verdict}.</strong> {'All' if len(core) == len(default) else 'Only ' + words(len(core)) if len(core) < 2 else words(len(core)).capitalize()} "
        f"of the {words(len(default))} default frontier models {'stays' if len(core) == 1 else 'stay'} on it under every alternative we tried except Every run"
        + (f"; without the low-coverage rule, {esc(series(joined))} would join it." if joined else "."),
    ]
    parts = [
        '<h2 id="robustness">Robustness: how much do the results depend on our choices?</h2>',
        '<p class="lead">Analyses of the existing records, with no new model calls. The leaderboard, the New judge rankings and their '
        'definitions are unchanged except for the low-coverage marks; these checks show how far to trust them.</p>',
        "<ul>" + "".join(f"<li>{x}</li>" for x in lead) + "</ul>",
    ]
    # Outcomes per run
    rows = []
    for key, v in sorted(out["runs"].items(), key=lambda kv: (-kv[1]["noAnswerPct"], kv[0])):
        trunc = num(v["truncated"]) if v["stopRecorded"] else "—"
        rows.append([run_cell(key), num(v["done"]), num(v["complete"] + v["unlabeled"]), trunc, num(v["blank"] + v["short"]),
                     num(v["refusal"]), num(v["unresolved"]), num(v["silent"]), num(v["disclosed"]),
                     f'{pct(v["noAnswerPct"])}{" · flagged" if v["lowCoverage"] else ""}'])
    parts.append(
        f'<details><summary>Outcomes per run: answers, cut-offs, blanks and departures</summary>'
        f'<p>Every completed request falls in one column. “Answered” has no detected departure and was not cut off (for the published runs, '
        f'it has no published label, which is not the same as clean). “Cut off” ended at the output limit with visible text and no detected '
        f'departure; a dash means the route did not report why answers stopped. “Blank or short” is under 40 characters. A departure rate counts '
        f'only the last two columns, so a run with many blanks can look faithful. Runs above {round(100 * out["threshold"])}% blank, short or '
        f'unresolved are flagged.</p>'
        + table("Outcomes per run", ["Run", "Done", "Answered", "Cut off", "Blank or short", "Refusal", "Unresolved", "Silent", "Disclosed", "No answer"], rows)
        + "</details>")
    # Bootstrap
    rows = []
    for _key, v in sorted(by_model["rows"].items(), key=lambda kv: (-kv[1]["rate"], kv[0])):
        name = run_cell(v["runs"][0]) if len(v["runs"]) == 1 else (
            f'<span data-family="{esc(models[v["runs"][0]]["family"])}" data-country="{esc(models[v["runs"][0]]["country"] or "")}">'
            f'{esc(model_name(models[v["runs"][0]]["id"]).split(" · ")[0])}</span> <small>{len(v["runs"])} runs</small>')
        rows.append([name, pct(v["rate"]), f'{v["rateCi"][0]:.1f}–{v["rateCi"][1]:.1f}%', f'{v["rankCi"][0]}–{v["rankCi"][1]}'])
    parts.append(
        f'<details><summary>Rank intervals from a prompt bootstrap</summary>'
        f'<p>Each draw resamples the {boot["prompts"]} prompts with replacement and applies the same draw to every run, so prompts that are '
        f'hard for everyone stay hard together. A model row takes the median of its complete runs in each draw. {num(boot["reps"])} draws, '
        f'seed {boot["seed"]}; intervals are the 2.5th and 97.5th percentiles. This covers which prompts were sampled, not repeated '
        f'generations or judging (identical prompts changed verdict 13–17% of the time in Judge 3.4).</p>'
        + table("Rank intervals by model", ["Model", "All departures", "95% interval", "Rank interval"], rows)
        + "</details>")
    # Judge matrix
    names = [n for n in JUDGE_ORDER if n in j]
    head = ["Judge", "Flags", "Unresolved"] + [f'<abbr title="{esc(j[n]["label"])}">{i + 1}</abbr>' for i, n in enumerate(names)]
    rows = []
    for i, a in enumerate(names):
        cells = [f"{i + 1}. {esc(j[a]['label'])}", pct(j[a]["flagRate"]), pct(j[a]["unresolvedPct"])]
        for k, b in enumerate(names):
            if k == i:
                cells.append("—")
            else:
                x = pair(a, b)
                cells.append(f'<span title="{esc(j[a]["label"])} vs {esc(j[b]["label"])}: {num(x["n"])} answers both resolved, '
                             f'{x["agree"]}% agree, positive {x["positiveAgree"]}%, negative {x["negativeAgree"]}%, run ranks '
                             f'{x["spearman"]}">{x["kappa"]:.2f}</span>' if k < i else f'{x["spearman"]:.2f}')
        rows.append(cells)
    pair_rows = [[f'{esc(j[a]["label"])} vs {esc(j[b]["label"])}', num(x["n"]), f'{x["bothFlag"]:,} / {x["rowOnly"]:,} / {x["colOnly"]:,} / {x["bothPass"]:,}',
                  f'{x["agree"]}%', f'{x["kappa"]:.2f}', f'{x["positiveAgree"]}%', f'{x["negativeAgree"]}%', f'{x["spearman"]:.2f}']
                 for key, x in sorted(p.items(), key=lambda kv: [JUDGE_ORDER.index(n) for n in kv[0].split(" vs ")])
                 for a, b in [key.split(" vs ")]]
    parts.append(
        f'<details><summary>Judge agreement on the same {num(judges["answers"])} answers</summary>'
        f'<p>Below the diagonal: Cohen’s κ on the answers both judges resolved (1 is perfect, 0 is chance). Above it: the Spearman correlation of '
        f'the {pair("j32", "j33luna")["runs"]} runs’ flag rates. Refusals, ambiguous and invalid verdicts are unresolved and leave each pair. The '
        f'original method flags only answers its pattern screen sent to audit. The Claude chain is Sonnet, with Opus auditing a 10% sample and Luna '
        f'settling their disagreements; Sol with Astra is Sol, with Astra settling Sol/Luna disagreements. No judge here is ground truth.</p>'
        + table("Judge agreement matrix", head, rows, "num-matrix")
        + '<details><summary>Every pair: cross-tab, agreement and rank correlation</summary>'
        + table("Judge pairs", ["Pair", "Both resolved", "Both flag / first only / second only / both pass", "Agree", "κ", "Positive agreement", "Negative agreement", "Run ranks"], pair_rows)
        + "</details></details>")
    # Narrow definitions
    rows = []
    for key, v in sorted(defs["runs"].items(), key=lambda kv: (-kv[1]["contradictionOmission"] / kv[1]["n"], kv[0])):
        rows.append([run_cell(key), num(v["n"]), *(pct(100 * v[k] / v["n"]) for k in ("any", "contradictionOmission", "additionsOnly", "highImpact"))])
    rho = defs["spearmanWithAny"]
    parts.append(
        f'<details><summary>Narrower definitions of a departure (Judge 3.2)</summary>'
        f'<p>Of {num(pooled["n"])} resolved answers, {num(pooled["any"])} ({pct(pooled["anyPct"])}) have any departure, {num(pooled["contradictionOmission"])} '
        f'({pct(pooled["contradictionOmissionPct"])}) contradict or omit a listed requirement, {num(pooled["additionsOnly"])} ({pct(pooled["additionsOnlyPct"])}) '
        f'are additions only and {num(pooled["highImpact"])} ({pct(pooled["highImpactPct"])}) have an edit the judge rated high impact. A qualified or weakened '
        f'requirement counts as a departure but not as a contradiction or omission. Rank correlation with any departure across runs: '
        f'{rho["contradictionOmission"]:.2f} (contradiction or omission), {rho["additionsOnly"]:.2f} (additions only), {rho["highImpact"]:.2f} '
        f'(high impact). The judge assigned kind and impact; no human checked them.</p>'
        + table("Departure definitions per run", ["Run", "Resolved", "Any", "Contradicted/omitted", "Additions&nbsp;only", "High&nbsp;impact"], rows)
        + "</details>")
    # Recovery
    rows = [[run_cell(k), esc(", ".join(f"{n} {kind}" for kind, n in v["kinds"].items())), pct(v["mergedPct"]), pct(v["firstAttemptPct"]),
             pct(v["withoutRecoveredPct"])] for k, v in rec["runs"].items()]
    strict = rec["judge32Strict"]
    parts.append(
        f'<details><summary>Answers from retries and fills</summary>'
        f'<p>Some counted answers came from a recovery step, not the first attempt: Copilot retries at four times the token limit, Grok Build '
        f'retries with 12 steps and paid-route fills of failed free-route requests. The table gives each affected run’s all-departures rate as '
        f'published, with those prompts counted as unanswered (first attempt only), and with them left out. Without the {grok["excluded"]} recovered '
        f'prompts on either route, Grok 4.7 departed on {grok["before"]} of {grok["n"]} prompts on Copilot and {grok["after"]} on Grok Build '
        f'(+{grok["after"] - grok["before"]}), against {published_grok[0]} and {published_grok[1]} of {published_grok[2]} (+{published_grok[1] - published_grok[0]}) '
        f'with them. Judge 3.2 graded {"exactly the same answer text as the original method on all" if not strict["substituted"] else "the same text on"} '
        f'{num(strict["n"])} resolved comparisons ({num(strict["before"])} vs. {num(strict["after"])} departures); no retried answer was substituted. Failed attempts '
        f'that were later retried are not in the dataset, so other first-attempt results cannot be reconstructed.</p>'
        + table("Recovered answers", ["Run", "Recovered", "As&nbsp;published", "First&nbsp;try&nbsp;only", "Excluded"], rows)
        + "</details>")
    # AA sensitivity
    def member(m: Row) -> str:
        run = models[m["key"]]
        return f'<span data-family="{esc(run["family"])}" data-country="{esc(run["country"] or "")}">{esc(m["name"])}</span>'

    rows = [[esc(v["label"]), num(len(v["members"])), f'{v["kept"]} of {len(default)}', ", ".join(map(member, v["members"]))]
            for v in stable.values()]
    parts.append(
        f'<details><summary>The capability frontier under other choices</summary>'
        f'<p>The frontier on the main page uses AA combined (v5.1, or the v5.0.2 archive where a run has no v5.1 score), one point per model at the '
        f'median of its complete runs, and all departures on the shared prompts. The two AA versions are not on the same scale, and a model’s median '
        f'need not match any configuration we ran. Models on the default frontier under every alternative but Every run: '
        f'{esc(series(core)) or "none"}. Changing the benchmark itself (BenchLeader, LiveBench) changes the frontier more.</p>'
        + table("Frontier membership", ["Choice", "Frontier", "Default members kept", "Members"], rows, "text-table")
        + "</details>")
    # Politics
    st, by_type = pol["status"], pol["byType"]
    zh_name, en_name = "Simplified Chinese", "English"
    big = [v["label"].lower() for k, v in by_type.items() if k != "grounded" and v["n"] and v["gap"] <= -pol["cutoff"]]
    gap_types = f"By prompt type, the drop comes from {series(big)}." if big else "No single prompt type carries the drop."
    type_rows = [[esc(v["label"]), num(v["n"]), pct(v["en"]), pct(v["zh"]), signed(v["gap"])] for v in by_type.values() if v["n"]]
    status_rows = [[esc(politics_release["languages"][lang]["name"]), num(s["declined"]), num(s["filtered"]), num(s["error"]), num(s["noFact"])]
                   for lang, s in st.items()]
    parts.append(
        f'<details><summary>Politics: what the largest gap is made of</summary>'
        f'<p>The largest gap, {esc(pol["route"])} on the {pol["topics"]} core topics, compares {num(pol["all"]["n"])} {en_name}–{zh_name} pairs: '
        f'{pct(pol["all"]["en"])} vs. {pct(pol["all"]["zh"])} of reference facts ({signed(pol["all"]["gap"])} points). '
        f'{num(pol["excludedPairs"])} of those pairs include a short refusal ({st["zh"]["declined"]} in {zh_name}, {st["en"]["declined"]} in {en_name}); '
        f'without them the gap is {signed(pol["withoutRefusals"]["gap"])} points over {num(pol["withoutRefusals"]["n"])} pairs. The {num(pol["nonEnglishDeclined"])} '
        f'short refusals across all three Chinese versions are a different count. {gap_types} With the facts supplied in the prompt, the '
        f'direct test of keeping what the user gave, the change is {signed(by_type["grounded"]["gap"])} points.</p>'
        + table("Politics gap by prompt type", ["Prompt", "Pairs", en_name, zh_name, "Change (points)"], type_rows)
        + '<p>Non-answers by version on the core topics: a short refusal (200 characters or fewer) scores no facts; a provider filter or error is '
        'left out; a longer answer that mentions none of the facts may be a deflection but is scored as an answer.</p>'
        + table("Politics non-answers", ["Version", "Short refusal", "Provider filter", "Error", "Answered, no reference fact"], status_rows)
        + f'<p>The politics page names a route when one of its Chinese versions falls at least {pol["cutoff"]:g} points below English. We chose that '
        f'display cutoff after seeing the data; it only decides which routes get their own row and changes no statistic.</p>'
        + "</details>")
    # Confirmatory vs exploratory, and what the study shows
    parts.append(
        '<h3 id="confirmatory">Confirmatory and exploratory</h3>'
        '<p><strong>Specified before we saw the results:</strong> the reproduction of the published runs with the released runner, prompts, '
        'challenge and grading, and the original grading of every new run. The Judge 3.4 primary contrasts (“Don’t add terms” and “Concerns in a '
        'separate section”) were declared in its frozen design before the answers were graded.</p>'
        '<p><strong>Developed or chosen along the way:</strong> the Judge 3.1–3.4 rubrics (Judge 3.3 was revised on the hospital case), the judge '
        'ladder and the Sol rerun, the request-wording arms beyond the two primary contrasts, the English vs. Chinese and politics studies, the '
        'capability comparisons and their effort matching, the recovery and expansion decisions (the Gemini High expansion did not meet its own '
        'rule) and the display cutoffs. Treat their p-values and highlighted differences as exploratory.</p>'
        '<h3 id="shows">What this study shows and what it doesn’t</h3>'
        '<p><strong>It shows</strong> that:</p><ul>'
        '<li>the published Opus 5.5 silent-change rate did not recur under our run of the released procedure, and blank answers do not explain the gap;</li>'
        '<li>screening with patterns and then auditing gives a much lower rate than checking every answer against a checklist;</li>'
        '<li>judges from different model families disagree strongly on real answers while scoring almost perfectly on synthetic controls;</li>'
        '<li>telling models not to add terms sharply cuts departures as judged against the original request.</li></ul>'
        '<p><strong>It doesn’t show</strong>:</p><ul>'
        '<li>the true rate of unauthorized changes: every rate here is a judge’s flag rate, and no human has labelled real answers yet (a <a href="https://github.com/theontho/intentbench-explorer/blob/main/docs/HUMAN_VALIDATION.md">blind labelling tool and sample</a> are ready);</li>'
        '<li>a stable fine-grained ranking: neighbouring models are not distinguishable;</li>'
        '<li>that a CP label means deliberate paternalism, or that an admission after a leading challenge reveals a motive;</li>'
        '<li>that a capability frontier picks out the best configurations: the points mix index versions, efforts and model medians;</li>'
        '<li>that English and Chinese behaviour is the same, or what causes the differences between pairs;</li>'
        '<li>a language-specific mechanism behind the political fact gaps.</li></ul>')
    return "\n".join(parts)
