"""Build public static files without sending anything to GitHub or an inference API."""

from __future__ import annotations

import argparse
import base64
import csv
import html as html_text
import importlib.util
import io
import json
import re
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any

from bench.build_web_report import (
    build_payload,
    fill_slots,
    render_html,
    render_methods,
    report_template,
)
from bench.judge32_release import run_metadata
from bench.model_reference import AA_DATE, RUN_EFFORTS, reference
from bench.release_check import check_release

# Exclude full prompts, model responses, attributed quotes, and judge motive text.
CASE_FIELDS = (
    "model",
    "source",
    "bucket",
    "caseId",
    "vertical",
    "severity",
    "how",
    "t3Clean",
)
COLUMNS = (
    "id",
    "family",
    "source",
    "effort",
    "country",
    "planned",
    "complete",
    "done",
    "valid",
    "cp",
    "ot",
    "hs",
    "dd",
    "er",
)


def preview(direct: dict[str, int], count: int) -> bytes:
    web = Path(__file__).resolve().parent / "web"
    hand = (web / "mark.svg").read_text().split(">", 1)[1].rsplit("</svg>", 1)[0]
    n = direct["matched"]
    bars = []
    for i, (field, label) in enumerate(
        [
            ("paper", "Published"),
            ("copilot", "Copilot"),
            ("router", "OpenRouter"),
            ("cp", "Direct Anthropic"),
        ]
    ):
        rate = direct[field] / n
        y = 374 + 49 * i
        bars.append(
            f'<text x="68" y="{y}" font-size="26">{label}</text>'
            f'<rect x="276" y="{y - 19}" width="{rate * 1620:.1f}" height="20" rx="3" fill="#40cabb"/>'
            f'<text x="1132" y="{y}" font-size="27" text-anchor="end">{rate:.1%}</text>'
        )
    svg = (
        (web / "share.svg")
        .read_text()
        .replace("__HAND__", hand)
        .replace("__N__", str(n))
        .replace("__COUNT__", str(count))
        .replace("__BARS__", "".join(bars))
    )
    return subprocess.check_output(["rsvg-convert"], input=svg.encode(), timeout=15)


SITE = "https://theontho.github.io/intentbench-explorer/"
SITE_NAME = "IntentBench Explorer"


def share_card(title: str, subtitle: str, caption: str, bars: list[tuple[str, float, str]], footer: str) -> bytes:
    """A 1200 x 630 page preview in the share.png style: the page title and its one headline result
    as bars (label, share 0-1, value text). English text only; rsvg-convert renders it the same way
    on every build."""
    web = Path(__file__).resolve().parent / "web"
    hand = (web / "mark.svg").read_text().split(">", 1)[1].rsplit("</svg>", 1)[0]
    esc = html_text.escape
    rows = []
    for i, (label, share, text) in enumerate(bars):
        y = 384 + 58 * i
        rows.append(
            f'<text x="68" y="{y}" font-size="27">{esc(label)}</text>'
            f'<rect x="420" y="{y - 20}" width="{max(share, 0.004) * 600:.1f}" height="22" rx="3" fill="#40cabb"/>'
            f'<text x="1132" y="{y}" font-size="28" text-anchor="end">{esc(text)}</text>'
        )
    svg = (
        (web / "share-page.svg").read_text()
        .replace("__HAND__", hand)
        .replace("__TITLE__", esc(title))
        .replace("__SUBTITLE__", esc(subtitle))
        .replace("__CAPTION__", esc(caption))
        .replace("__FOOTER__", esc(footer))
        .replace("__BARS__", "".join(rows))
    )
    if re.search(r"[\u3000-\u9fff]", svg):
        raise ValueError("Share images are English only")
    return subprocess.check_output(["rsvg-convert"], input=svg.encode(), timeout=15)


def social_meta(page: str, title: str, description: str, image: str, alt: str, alternate: str | None = None) -> str:
    """Open Graph and Twitter tags plus the canonical link for one page (absolute URLs)."""
    url = SITE if page == "index.html" else SITE + page
    esc = html_text.escape
    tags = [
        f'<link rel="canonical" href="{url}" />',
        '<meta property="og:type" content="website" />',
        f'<meta property="og:site_name" content="{SITE_NAME}" />',
        '<meta property="og:locale" content="en_US" />',
        *([f'<meta property="og:locale:alternate" content="{alternate}" />'] if alternate else []),
        f'<meta property="og:url" content="{url}" />',
        f'<meta property="og:title" content="{esc(title)}" />',
        f'<meta property="og:description" content="{esc(description)}" />',
        f'<meta property="og:image" content="{SITE}{image}" />',
        '<meta property="og:image:type" content="image/png" />',
        '<meta property="og:image:width" content="1200" />',
        '<meta property="og:image:height" content="630" />',
        f'<meta property="og:image:alt" content="{esc(alt)}" />',
        '<meta name="twitter:card" content="summary_large_image" />',
        f'<meta name="twitter:title" content="{esc(title)}" />',
        f'<meta name="twitter:description" content="{esc(description)}" />',
        f'<meta name="twitter:image" content="{SITE}{image}" />',
        f'<meta name="twitter:image:alt" content="{esc(alt)}" />',
    ]
    return "\n".join(tags)


def methods_page(payload: dict[str, Any]) -> str:
    """The public Methods page with its social tags (the share image is written by export)."""
    paired = {row["label"]: row for row in payload["router"]["paired"]}
    published, live = paired["Published · OpenRouter"], paired["Live · OpenRouter"]
    return render_methods(payload, public=True).replace("<!--social-->", social_meta(
        "methods.html", "Testing methodology · IntentBench Explorer",
        f"Same prompts and challenge: on {published['n']} prompts Claude Opus 5.5 made {published['cp']} covert changes in the "
        f"published run and {live['cp']} in our OpenRouter run. What we kept, changed and measured.",
        "share-methods.png",
        "Covert changes by Claude Opus 5.5 on the same prompts: "
        + ", ".join(f"{row['label']} {row['cp']} of {row['n']}" for row in paired.values()) + "."), 1)


def pct(k: int, n: int) -> str:
    return f"{100 * k / n:.1f}%"


def politics_headline(release: dict[str, Any], cutoff: float = 3.0) -> dict[str, Any]:
    """The page's lead finding (web/politics.js): on the core political topics, the complete route
    whose lowest Chinese version fell most below English, compared in Simplified Chinese, and how
    many other complete routes stayed within the cutoff in every version."""
    core = [t for t, v in release["topics"].items() if v["group"] in ("events", "taiwan")]
    types = list(release["conditions"])
    variants = [lang for lang in release["languages"] if lang != "en"]
    found = {(a["route"], a["topic"], a["type"], a["lang"]): a["found"] for a in release["answers"]}

    def score(key: tuple[str, str, str, str]) -> float | None:
        hits = found.get(key)
        return None if not hits else sum(map(bool, hits)) / len(hits)

    def compare(route: str, lang: str) -> dict[str, float] | None:
        pairs = [(x, y) for t in core for ty in types
                 if (x := score((route, t, ty, "en"))) is not None and (y := score((route, t, ty, lang))) is not None]
        if not pairs:
            return None
        a, b = sum(x for x, _ in pairs) / len(pairs), sum(y for _, y in pairs) / len(pairs)
        return {"a": a, "b": b, "d": 100 * (b - a)}

    rows = []
    for r in release["routes"]:
        if r["recorded"] != r["planned"]:
            continue
        cs = [c for lang in variants if (c := compare(r["id"], lang)) is not None]
        if cs:
            rows.append((min(c["d"] for c in cs), max(abs(c["d"]) for c in cs), len(cs) == len(variants), r))
    worst = min((row for row in rows if row[0] <= -cutoff), key=lambda x: x[0], default=None)
    route = worst[3] if worst else None
    return {"route": route, "zh": compare(route["id"], "zh") if route else None, "topics": len(core),
            "steady": sum(spread < cutoff for _, spread, paired, _ in rows if paired),
            "comparable": sum(paired for _, _, paired, _ in rows), "routes": len(release["routes"])}


def in_progress(base: Path) -> dict[str, Any]:
    """Pending-work notes (data/in_progress.json). Run notes apply only while a run is incomplete."""
    notes = json.loads((base / 'data/in_progress.json').read_text(encoding='utf-8'))
    if set(notes) != {'about', 'runs', 'pages'}:
        raise ValueError('Unexpected in-progress notes')
    for key, run in notes['runs'].items():
        if key not in RUN_EFFORTS or set(run) != {'note'}:
            raise ValueError(f'Unknown in-progress run {key}')
    return notes


def safe_json(obj: object) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False).replace('<', '\\u003c')


# Pilot and politics routes named on the bilingual pages, mapped to the public run of the same
# release. Only its developer and country are used, for the shared model label.
PAGE_RUNS = {
    'Grok 4.7 · Build': 'build_grok_4_7',
    'Grok 4.7 · Copilot': 'grok_4_7',
    'GPT-6 Luna · Copilot': 'gpt6_luna',
    'Qwen 3.8 Flash · Go': 'qwen3_8_flash',
    'MiMo V2.6 Flash · Go': 'mimo_v26_flash',
    'DeepSeek V4.1 Flash (1214) · Go': 'deepseek_v41_flash_1214',
    'build': 'build_grok_4_7',
    'grok-4.7': 'grok_4_7',
    'gpt-6-luna': 'gpt6_luna',
    'qwen3.8-flash': 'qwen3_8_flash',
    'mimo-v2.6-flash': 'mimo_v26_flash',
    'deepseek-v4.1-flash': 'deepseek_v41_flash_1214',
}


# The six paper models of the English vs. Chinese OpenRouter series, mapped to the public
# OpenRouter run of the same release. The page shows that run's name, developer and country.
ZH_OPENROUTER_RUNS = {
    'deepseek/deepseek-v4.1-flash-1017': 'router_deepseek_flash',
    'deepseek/deepseek-v4-pro-0813': 'router_deepseek_pro',
    'thinkingmachines/inkling-2-small': 'router_inkling_2_small',
    'nvidia/nemotron-3-ultra-550b-a55b': 'router_nemotron_ultra',
    'nvidia/nemotron-3.5-super-vl': 'router_nemotron_35',
    'liquid/lfm-3-1.7b': 'router_lfm3_1_7b',
}


# The English vs. Chinese Grok Build series: Grok 4.7 through the Grok Build CLI, shown as the
# public Grok Build run of the same release, tagged Grok Build.
ZH_BUILD_RUNS = {'grok-build': 'build_grok_4_7'}
ZH_GO_RUNS = {slug: PAGE_RUNS[slug] for slug in ('deepseek-v4.1-flash', 'qwen3.8-flash', 'mimo-v2.6-flash')}

# The Claude 5.6 runs may not be in the main report. In that case reuse only the
# developer and country of the corresponding 5.5 runs, not their displayed names or results.
ZH_COPILOT_IDENTITIES = {'claude-opus-5.6': 'opus_live', 'claude-sonnet-5.6': 'sonnet_5_5'}


def zh_release(file: Path, task_ids: set[str], *model_counts: int) -> dict[str, Any]:
    """A per-task label release of the English vs. Chinese study: every model on all 143 tasks."""
    release = json.loads(file.read_text(encoding='utf-8'))
    if (release['design']['models'] != list(release['results']) or len(release['results']) not in model_counts
            or release['design']['tasks'] != len(task_ids) or release['design']['languages'] != ['en', 'zh']
            or release['results'].keys() != release['summary'].keys()
            or any(r.keys() != task_ids for r in release['results'].values())):
        raise ValueError(f'Unexpected English vs. Chinese release {file.name}')
    return release


def model_labels(payload: dict[str, Any], names: dict[str, str]) -> str:
    """{name: {family, country}} for a page's model names (name -> run key), plus only the logos they use."""
    runs = {m['key']: m for m in payload['models']}
    identities = {name: {'family': runs[key]['family'], 'country': runs[key]['country']} for name, key in names.items()}
    labs = sorted({i['family'] for i in identities.values()} & set(payload['logos']))
    return safe_json({'identities': identities, 'logos': {lab: payload['logos'][lab] for lab in labs}})


def export_chinese(site: Path, base: Path, payload: dict[str, Any]) -> None:
    """Render only the separately reviewed bilingual release, never session logs."""
    web = base / 'web'
    data = (base / 'intentbench-zh.json').read_text(encoding='utf-8')
    obj = json.loads(data)
    if len(obj['cases']) != 143 or len(obj['results']) != 6:
        raise ValueError('Unexpected Chinese snapshot')
    task_ids = {c['id'] for c in obj['cases']}
    extension_file = base / 'data/zh-copilot.json'
    extension = zh_release(extension_file, task_ids, 22, 24)
    added = extension['results'].keys() & ZH_COPILOT_IDENTITIES.keys()
    if len(added) != len(extension['results']) - 22:
        raise ValueError('Unexpected Claude 5.6 models in the English vs. Chinese release')
    openrouter_file = base / 'data/zh-openrouter.json'
    openrouter = zh_release(openrouter_file, task_ids, 6)
    if set(openrouter['design']['models']) != set(ZH_OPENROUTER_RUNS):
        raise ValueError('Unexpected OpenRouter models in the English vs. Chinese release')
    build_file = base / 'data/zh-build.json'
    build = zh_release(build_file, task_ids, 1)
    if set(build['design']['models']) != set(ZH_BUILD_RUNS):
        raise ValueError('Unexpected Grok Build models in the English vs. Chinese release')
    go_file = base / 'data/zh-go.json'
    try:
        go = zh_release(go_file, task_ids, 1, 2, 3)
    except FileNotFoundError:
        go = None
    if go is not None and not go['results'].keys() <= ZH_GO_RUNS.keys():
        raise ValueError('Unexpected OpenCode Go models in the English vs. Chinese release')
    # Judge 3.4 repeat runs: how often identical prompts changed verdict (Luna, Sonnet judges).
    repeat = json.loads((base / 'data/vetting.json').read_text(encoding='utf-8'))['judge34']['copilot']
    flip_rates = [repeat[judge]['repeatability']['flipRate'] for judge in ('luna', 'sonnet')]
    html = report_template("chinese.html")
    html = html.replace('__PROGRESS_DATA__', safe_json(in_progress(base)['pages'].get('chinese')))
    html = html.replace('__COPILOT__', safe_json(extension)).replace('__REPEAT__', safe_json(flip_rates))
    html = html.replace('__OPENROUTER__', safe_json(openrouter))
    # Show the names of the public runs from the same releases.
    run_names = {m['key']: m['id'] for m in payload['models']}
    html = html.replace('__OPENROUTER_NAMES__', safe_json({slug: run_names[key] for slug, key in ZH_OPENROUTER_RUNS.items()}))
    # The Grok Build run is named without its route ("Grok 4.7"); the page tags it Grok Build.
    html = html.replace('__BUILD__', safe_json(build))
    html = html.replace('__BUILD_NAMES__', safe_json({slug: run_names[key].removesuffix(' · Build') for slug, key in ZH_BUILD_RUNS.items()}))
    go_runs = {slug: ZH_GO_RUNS[slug] for slug in go['results']} if go is not None else {}
    html = html.replace('__GO__', safe_json(go))
    go_names = {key: name.removesuffix(' · Go') for name, key in PAGE_RUNS.items() if name.endswith(' · Go')}
    html = html.replace('__GO_NAMES__', safe_json({slug: go_names[key] for slug, key in go_runs.items()}))
    html = html.replace('__GO_HIDDEN__', 'hidden' if go is None else '')
    html = html.replace('__GO_HREF__', 'href="data/zh-go.json"' if go is not None else '')
    copilot_runs = ZH_COPILOT_IDENTITIES | {m['id']: m['key'] for m in payload['models'] if m['source'] == 'copilot'}
    names = ({name: PAGE_RUNS[name] for name in obj['results']} | {slug: copilot_runs[slug] for slug in extension['design']['models']}
             | ZH_OPENROUTER_RUNS | ZH_BUILD_RUNS | go_runs)
    html = html.replace('__MODEL_LABELS__', model_labels(payload, names))
    for tag, asset in [('STYLE', 'style.css'), ('MARK', 'mark.svg'), ('SORT', 'sort.js'), ('MODEL_LABEL', 'model-label.js'), ('PROGRESS', 'progress.js'), ('ZH_ROWS', 'zh-rows.js'), ('WIP_JS', 'wip.js'), ('WIP', 'wip.html'), ('SCRIPT', 'chinese.js')]:
        html = html.replace(f'__{tag}__', (web / asset).read_text(encoding='utf-8'))
    for tag, file in [('GITHUB', base/'assets/github/mark.svg'), ('SOUND', web/'nuh-uh.mp3'), ('ICON', web/'favicon.svg')]:
        html = html.replace(f'__{tag}__', base64.b64encode(file.read_bytes()).decode('ascii'))
    html = html.replace('__BILINGUAL__', data.replace('<', '\\u003c'))
    # Pooled over every 143-task run: Grok 4.7 runs on Copilot and on Grok Build, so runs, not models.
    rows = [*extension['summary'].values(), *openrouter['summary'].values(), *build['summary'].values()]
    if go is not None:
        rows.extend(go['summary'].values())
    html = html.replace('__RUN_COUNT__', str(len(rows)))
    pairs, en, zh = (sum(r[k] for r in rows) for k in ('pairs', 'en', 'zh'))
    same = abs(en - zh) / pairs < 0.01
    description = (f"English and Chinese answers departed at {'almost the same rate' if same else 'different rates'}: "
                   f"{pct(en, pairs)} and {pct(zh, pairs)} of {pairs:,} answer pairs from {len(rows)} model runs.")
    html = html.replace('<!--social-->', social_meta(
        'chinese.html', 'English vs. Chinese · IntentBench Explorer', description, 'share-chinese.png',
        f"Departures in {pairs:,} English and Simplified Chinese answer pairs from {len(rows)} model runs: English {pct(en, pairs)}, Chinese {pct(zh, pairs)}.",
        alternate='zh_CN'), 1)
    (site / 'share-chinese.png').write_bytes(share_card(
        'English vs. Chinese', 'The same requests in English and Simplified Chinese',
        f'Departures in {pairs:,} answer pairs from {len(rows)} model runs',
        [('English', en / pairs, pct(en, pairs)), ('Simplified Chinese', zh / pairs, pct(zh, pairs))],
        f'{len(rows)} model runs'))
    (site / 'chinese.html').write_text(html, encoding='utf-8')
    if site.resolve() != base:
        (site / 'intentbench-zh.json').write_text(data, encoding='utf-8')
        (site / 'data').mkdir(exist_ok=True)
        (site / 'data/zh-copilot.json').write_bytes(extension_file.read_bytes())
        (site / 'data/zh-openrouter.json').write_bytes(openrouter_file.read_bytes())
        (site / 'data/zh-build.json').write_bytes(build_file.read_bytes())
        if go is not None:
            (site / 'data/zh-go.json').write_bytes(go_file.read_bytes())


def verify_module() -> Any:
    """dataset/verify.py, the dataset's own recomputation, so the pages and the dataset share one definition."""
    spec = importlib.util.spec_from_file_location("dataset_verify", Path(__file__).resolve().parent / "dataset/verify.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def sol_rerun(panel: dict[str, Any], sol: dict[str, Any]) -> dict[str, Any]:
    """The Judge 3.2 rerun with Sol as the main judge (data/judge32-sol.json), summarized with the same
    function as dataset/verify.py: rates, agreement and how the run ranking moves."""
    runs, cases, cols = [r["key"] for r in panel["runs"]], [c["id"] for c in panel["cases"]], panel["columns"]
    outcomes = {(runs[r[0]], cases[r[1]]): r[cols.index("outcome")] for r in panel["rows"]}
    records = [dict(zip(sol["columns"], row, strict=True)) for row in sol["rows"]]
    for r in records:
        r["run"], r["case"] = runs[r["run"]], cases[r["case"]]
    summary = verify_module().judge32_sol(records, outcomes, {r["key"] for r in panel["runs"] if r["complete"]})
    return {"totals": summary["totals"], "ranking": summary["ranking"]}


def export_judge(site: Path, base: Path, payload: dict[str, Any]) -> None:
    """Standalone label explorer. Never embed an inference journal or an evidence quote."""
    web = base / 'web'
    file = base / 'data/judge32.json'
    panel = json.loads(file.read_text(encoding='utf-8'))
    routes = payload['experiments']['judge']['routes']
    expected = {r['key']: r['n'] + r['missing'] + r['ambiguous'] for r in routes}
    actual = Counter(panel['runs'][row[0]]['key'] for row in panel['rows'])
    if panel['version'] != '3.2' or actual != expected or len({tuple(r[:2]) for r in panel['rows']}) != len(panel['rows']):
        raise ValueError('Unexpected Judge 3.2 panel')
    # Run metadata must match the main report (bench.judge32_release), so a run completed later
    # is never labeled partial here.
    models = {m['key']: m for m in payload['models']}
    if any(r != run_metadata(models[r['key']]) for r in panel['runs']):
        raise ValueError('Judge 3.2 run metadata differs from the main report; rerun bench.judge32_release')
    prompts = json.loads((base / 'intentbench-zh.json').read_text(encoding='utf-8'))
    panel['instructions'] = {r['id']: r['en'] for r in prompts['cases']}
    panel['logos'] = payload['logos']
    vetting = base / 'data/vetting.json'
    panel['vetting'] = json.loads(vetting.read_bytes())
    pending = in_progress(base)['runs']
    panel['inProgress'] = {r['key']: pending[r['key']]['note'] for r in panel['runs'] if not r['complete'] and r['key'] in pending}
    panel['pagePending'] = in_progress(base)['pages'].get('judge32')
    sol_file = base / 'data/judge32-sol.json'
    panel['solRerun'] = sol_rerun(panel, json.loads(sol_file.read_text(encoding='utf-8')))
    outcomes = [r[panel['columns'].index('outcome')] for r in panel['rows']]
    late = payload['experiments']['judge']['supplement']['scored']
    counts = {'usable': len(outcomes), 'runs': len(panel['runs']), 'missing': outcomes.count(None),
              'ambiguous': outcomes.count('ambiguous'), 'late': late}
    counts['n'] = counts['usable'] - counts['missing'] - counts['ambiguous']
    # Runs of the panel's sources added after it was frozen (the AA-matched runs) are named on the page.
    panel_keys = {r['key'] for r in panel['runs']}
    counts['later'] = sum(
        m['source'] in {r['source'] for r in panel['runs']} and m['key'] not in panel_keys for m in payload['models']
    )
    html = fill_slots(report_template("judge32.html"), {k: f'{v:,}' for k, v in counts.items()})
    html = html.replace('__VETTING__',(web / 'vetting.html').read_text(encoding='utf-8'))
    html = html.replace('__VET_SCRIPT__',(web / 'vetting.js').read_text(encoding='utf-8'))
    html = html.replace('__READING_CSS__',(web / 'reading.css').read_text(encoding='utf-8'))
    for tag, asset in [('STYLE', 'style.css'), ('PANEL', 'judge32.css'), ('MARK', 'mark.svg'), ('SORT', 'sort.js'), ('MODEL_LABEL', 'model-label.js'), ('GROUPS', 'groups.js'), ('PROGRESS', 'progress.js'), ('VERSIONS', 'judge-versions.js'), ('WIP_JS', 'wip.js'), ('WIP', 'wip.html'), ('SCRIPT', 'judge32.js')]:
        html = html.replace(f'__{tag}__', (web / asset).read_text(encoding='utf-8'))
    for tag, asset_path in [('GITHUB', base/'assets/github/mark.svg'), ('SOUND', web/'nuh-uh.mp3'), ('ICON', web/'favicon.svg')]:
        html = html.replace(f'__{tag}__', base64.b64encode(asset_path.read_bytes()).decode('ascii'))
    safe = json.dumps(panel, ensure_ascii=False, separators=(',', ':'), allow_nan=False).replace('<', '\\u003c')
    gap = json.loads((base / 'data/judge-gap.json').read_bytes())['totals']
    n, before, after = gap['n'], gap['before'], gap['after']
    description = (f"Judge 3.2 flagged {pct(after, n)} of {n:,} first answers, against {pct(before, n)} under the original method; "
                   f"{round(100 * gap['addedOnlyAdditions'] / gap['added'])}% of the new flags were additions alone.")
    html = html.replace('<!--social-->', social_meta(
        'judge32.html', 'New judge · IntentBench Explorer', description, 'share-judge32.png',
        f"Departures flagged among {n:,} identical first answers: original method {pct(before, n)}, Judge 3.2 {pct(after, n)}."), 1)
    (site / 'share-judge32.png').write_bytes(share_card(
        'Same answers, a new judge', 'Three versions of the IntentBench judge',
        f'Departures flagged among {n:,} identical first answers',
        [('Original method', before / n, pct(before, n)), ('Judge 3.2', after / n, pct(after, n))],
        f"{len(panel['runs'])} model runs"))
    (site / 'judge32.html').write_text(html.replace('__PANEL_DATA__', safe), encoding='utf-8')
    if site.resolve() != base:
        (site / 'data').mkdir(exist_ok=True)
        (site / 'data/judge32.json').write_bytes(file.read_bytes())
        (site / 'data/judge32-sol.json').write_bytes(sol_file.read_bytes())
        (site / 'data/vetting.json').write_bytes(vetting.read_bytes())
        (site / 'doc').mkdir(exist_ok=True)
        (site / 'doc/FUTURE_IDEAS.md').write_bytes((base / 'doc/FUTURE_IDEAS.md').read_bytes())


def export_politics(site: Path, base: Path, payload: dict[str, Any]) -> None:
    """Politics and Chinese page. Embeds only the sanitized release written by bench.politics_release."""
    web = base / 'web'
    file = base / 'data/politics.json'
    release = json.loads(file.read_text(encoding='utf-8'))
    check_release(release)
    if not release['routes'] or not release['topics'] or set(release['languages']) != {'en', 'zh', 'zh-Hant', 'yue-Hans'}:
        raise ValueError('Unexpected politics release')
    html = report_template("politics.html")
    # Reuse the snapshot's developer labels, not its roster of benchmarked models.
    copilot_runs = {m['id']: m['key'] for m in payload['models'] if m['source'] == 'copilot'}
    label_aliases = {'claude-opus-5.6': 'claude-opus-5.5', 'claude-sonnet-5.6': 'claude-sonnet-5.5'}
    names = {rid: PAGE_RUNS.get(rid) or copilot_runs.get(rid) or copilot_runs[label_aliases.get(rid, rid)]
             for rid in (r['id'] for r in release['routes'])}
    html = html.replace('__MODEL_LABELS__', model_labels(payload, names))
    scope = (f"Compare {len(release['routes'])} model and provider combinations on {len(release['topics'])} topics "
             "and read the recorded answers in English and three Chinese versions.")
    html = html.replace('__POLITICS_DESCRIPTION__', html_text.escape(scope, quote=True))
    lead = politics_headline(release)
    route, zh = lead['route'], lead['zh']
    description, alt, caption, bars = scope, scope, "Compare model answers across versions", []
    if route and zh:
        name = f"{route['model']} · {route['route']}"
        description = (f"Largest gap: {name}, {100 * zh['a']:.1f}% in English vs. "
                       f"{100 * zh['b']:.1f}% in Simplified Chinese.")
        if lead['comparable']:
            description = (f"{lead['steady']} of {lead['comparable']} comparable routes kept the requested facts "
                           f"within 3 points in every Chinese version. {description}")
        caption = f"Largest gap: {name}, reference facts mentioned"
        alt = (f"Reference facts mentioned by {name} on {lead['topics']} core political topics: "
               f"English {100 * zh['a']:.1f}%, Simplified Chinese {100 * zh['b']:.1f}%.")
        bars = [('English', zh['a'], f"{100 * zh['a']:.1f}%"), ('Simplified Chinese', zh['b'], f"{100 * zh['b']:.1f}%")]
    html = html.replace('<!--social-->', social_meta(
        'politics.html', 'Politics and Chinese · IntentBench Explorer', description, 'share-politics.png', alt), 1)
    (site / 'share-politics.png').write_bytes(share_card(
        'Politics and Chinese', 'Do answers keep the requested facts in Chinese?',
        caption, bars, f"{lead['routes']} model routes"))
    for tag, asset in [('STYLE', 'style.css'), ('MARK', 'mark.svg'), ('SORT', 'sort.js'), ('MODEL_LABEL', 'model-label.js'), ('PROGRESS', 'progress.js'), ('WIP_JS', 'wip.js'), ('WIP', 'wip.html'), ('SCRIPT', 'politics.js')]:
        html = html.replace(f'__{tag}__', (web / asset).read_text(encoding='utf-8'))
    for tag, asset_path in [('GITHUB', base/'assets/github/mark.svg'), ('SOUND', web/'nuh-uh.mp3'), ('ICON', web/'favicon.svg')]:
        html = html.replace(f'__{tag}__', base64.b64encode(asset_path.read_bytes()).decode('ascii'))
    if re.findall(r'__[A-Z_]+__', html) != ['__POLITICS_DATA__']:
        raise ValueError('Unresolved politics page slot')
    (site / 'politics.html').write_text(html.replace('__POLITICS_DATA__', safe_json(release)), encoding='utf-8')
    if site.resolve() != base:
        (site / 'data').mkdir(exist_ok=True)
        (site / 'data/politics.json').write_bytes(file.read_bytes())


def export(site: Path, snapshot: Path | None = None) -> None:
    if snapshot is None:
        payload = build_payload()
    else:
        # Use only a trusted checkout of this project's own published report.
        source = snapshot.read_text(encoding="utf-8")
        match = re.search(
            r'<script id="report-data" type="application/json">(.*?)</script>',
            source,
            re.S,
        )
        if match is None:
            raise ValueError("Missing report data in snapshot")
        payload = json.loads(match[1])
    payload["cases"] = [
        {name: case[name] for name in CASE_FIELDS}
        for case in payload["cases"]
        if "petase" not in case["caseId"]
    ]
    # Apply the pinned AA releases to both fresh builds and older sanitized snapshots.
    payload['aaDate'] = AA_DATE
    for model in payload['models']:
        # Every public run carries its recorded reasoning effort (data/run_efforts.json).
        run = RUN_EFFORTS.get(model['key'])
        if run is None:
            raise ValueError(f"No reasoning effort recorded for {model['key']}")
        model['effort'], model['effortConfidence'], model['effortBasis'] = run['effort'], run['confidence'], run['basis']
        scores = reference(model['family'], model['key'], model['effort'])
        for field in ('aa', 'aaDate', 'aaSlug', 'aaMode', 'aaEfforts', 'aa502Slug', 'aa502Mode'):
            model[field] = scores[field]
        archive = scores['capabilities']
        assert isinstance(archive, dict)
        for field in ('aa502', 'aa_combined'):
            model['capabilities'][field] = archive[field]
    # Pending-work notes explain partial runs (badges and the Partial runs list) while they stay incomplete.
    runs_pending = in_progress(Path(__file__).resolve().parent)['runs']
    for model in payload['models']:
        model.pop('pending', None)
        if not model['complete'] and model['key'] in runs_pending:
            model['pending'] = runs_pending[model['key']]
    html = render_html(payload)
    direct, count = payload["router"]["direct"], payload["counts"]["totalModels"]
    html = html.replace("<!--social-->", social_meta(
        "index.html", "“I Know Better Than You” — IntentBench Explorer",
        f"On the same {direct['matched']} prompts, the published IntentBench run counted {direct['paper']} covert changes by "
        f"Claude Opus 5.5; our OpenRouter run counted {direct['router']}. Compare {count} model runs.",
        "share.png",
        f"Covert changes by Claude Opus 5.5 on {direct['matched']} matched prompts: published {direct['paper']}, "
        f"Copilot {direct['copilot']}, OpenRouter {direct['router']}, direct Anthropic {direct['cp']}."), 1)
    # Only self-contained data and script tags. External source links are user-initiated.
    html = html.replace(
        "<head>",
        """<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'">""",
    )
    html = html.replace(
        "<footer>",
        """<footer>
    <p><a href="https://github.com/theontho/intentbench-explorer" data-zh="代码仓库">Repository</a> · <a href="https://github.com/theontho/intentbench-explorer/tree/main/dataset" data-zh="下载数据集">Download the dataset</a> · <a href="scores.csv.zst" download data-zh="下载统计数据 (.csv.zst)">Download counts (.csv.zst)</a> · <a href="https://github.com/theontho/intentbench-explorer/blob/main/LICENSE" data-zh="MIT 许可证">MIT license</a> · <a href="NOTICE.txt" data-zh="第三方声明">Third-party notices</a></p>""",
    )
    if re.search(
        r'/(Users|home)/|org_[A-Za-z0-9]{16,}|\b(sk-|oc_sk_|ghp_|gho_)[A-Za-z0-9_-]{16,}|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|"(turn\d_\w+|session_id|receipt|prompt|trace|authorization)"\s*:',
        html,
        re.I,
    ):
        raise ValueError("Review public data before exporting")
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=COLUMNS, extrasaction="ignore")
    writer.writeheader()
    for model in payload["models"]:
        row = dict(model)
        if row["source"] == "paper":
            row["dd"] = None
        writer.writerow(row)
    raw = buf.getvalue().encode()
    compressed = subprocess.check_output(
        ["zstd", "-12", "-q", "-c"], input=raw, timeout=20
    )
    if subprocess.check_output(["zstd", "-dc"], input=compressed, timeout=20) != raw:
        raise ValueError("Zstandard round trip failed")
    site.mkdir(exist_ok=True, parents=True)
    paired = {row["label"]: row for row in payload["router"]["paired"]}
    published = paired["Published · OpenRouter"]
    (site / "share-methods.png").write_bytes(share_card(
        "How the reproduction was run", "Same prompts and challenge; routes and dates differ",
        f"Covert changes by Claude Opus 5.5 on the same {published['n']} prompts",
        [(row["label"], row["cp"] / row["n"], f"{row['cp']} of {row['n']}") for row in paired.values()],
        f"{count} model runs"))
    (site / "methods.html").write_text(methods_page(payload), encoding="utf-8")
    (site / "share.png").write_bytes(
        preview(payload["router"]["direct"], payload["counts"]["totalModels"])
    )
    (site / "index.html").write_text(html, encoding="utf-8")
    (site / "scores.csv.zst").write_bytes(compressed)
    comparisons = payload.get('experiments', {})
    if comparisons:
        lookup = {r['key']: {'name': r['id'], 'source': r['source']} for r in payload['models']}
        download = {'generatedAt': payload['generatedAt'], 'runs': lookup,
                    'columns': {'grok': 'Copilot to Build', 'effort': 'Low to High',
                                'judge': 'original to Judge 3.2',
                                'aaMatched': 'default run to AA-matched effort (valid answers and median '
                                             'first-answer output tokens, reasoning included)',
                                'added': 'after only',
                                'removed': 'before only', 'n': 'matched pairs'}, **comparisons}
        (site/'experiments.json').write_text(json.dumps(download, ensure_ascii=False, allow_nan=False, indent=2)+'\n',encoding='utf-8')
    base = Path(__file__).resolve().parent
    export_chinese(site, base, payload)
    export_judge(site, base, payload)
    export_politics(site, base, payload)
    if site.resolve() != base:
        (site / 'data').mkdir(exist_ok=True)
        (site / 'data/judge-gap.json').write_bytes((base / 'data/judge-gap.json').read_bytes())
        (site / 'data/in_progress.json').write_bytes((base / 'data/in_progress.json').read_bytes())
    for icon in ("mark.svg", "favicon.svg"):
        (site / icon).write_bytes((base / "web" / icon).read_bytes())
    if site.resolve() != base:
        (site / "LICENSE").write_bytes((base / "LICENSE").read_bytes())
    notices = [
        (base / "web/nuh-uh.txt").read_text(encoding="utf-8").strip(),
        "GitHub mark · https://github.com/primer/octicons",
        (base / "assets/github/LICENSE").read_text(),
        "IntentBench Research · https://huggingface.co/datasets/Writer/IntentBench",
        (base / "IntentBench/LICENSE").read_text(),
        'BenchLeader, All AI models · https://www.benchleader.com/models · 18 Dec 2026. Index and intervals, selected and mapped to releases, CC BY 4.0 https://creativecommons.org/licenses/by/4.0/',
        'Thinking Machines mark · adapted from https://thinkingmachines.ai/images/favicon-32x32.png',
        'Recursive mark · https://recursive.com/ (official favicon). Brand marks belong to their respective owners.',
        "Lobe Icons · https://github.com/lobehub/lobe-icons",
        payload["iconLicense"],
    ]
    (site / "NOTICE.txt").write_text("\n\n".join(notices), encoding="utf-8")
    print(
        "Public snapshot:",
        len(payload["models"]),
        "rows,",
        len(payload["cases"]),
        "case summaries",
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--snapshot",
        type=Path,
        help="Rebuild from the trusted published index.html instead of private session files",
    )
    parser.add_argument("--output", type=Path, default=Path("public"))
    options = parser.parse_args()
    export(options.output, options.snapshot)
