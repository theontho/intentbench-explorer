"""Build public static files without sending anything to GitHub or an inference API."""

from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import re
import subprocess
from pathlib import Path
from typing import Any

from bench.build_web_report import (
    build_payload,
    fill_slots,
    render_html,
    render_methods,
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
    'DeepSeek V4.1 Flash · Go': 'deepseek_v41_flash_1214',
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


def zh_release(file: Path, models: int) -> dict[str, Any]:
    """A per-task label release of the English vs. Chinese study: every model on all 143 tasks."""
    release = json.loads(file.read_text(encoding='utf-8'))
    if (release['design']['models'] != list(release['results']) or len(release['results']) != models
            or any(len(r) != 143 for r in release['results'].values())):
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
    extension_file = base / 'data/zh-copilot.json'
    extension = zh_release(extension_file, 22)
    openrouter_file = base / 'data/zh-openrouter.json'
    openrouter = zh_release(openrouter_file, 6)
    if set(openrouter['design']['models']) != set(ZH_OPENROUTER_RUNS):
        raise ValueError('Unexpected OpenRouter models in the English vs. Chinese release')
    # Judge 3.4 repeat runs: how often identical prompts changed verdict (Luna, Sonnet judges).
    repeat = json.loads((base / 'data/vetting.json').read_text(encoding='utf-8'))['judge34']['copilot']
    flip_rates = [repeat[judge]['repeatability']['flipRate'] for judge in ('luna', 'sonnet')]
    html = (web / 'chinese.html').read_text(encoding='utf-8')
    html = html.replace('__PROGRESS_DATA__', safe_json(in_progress(base)['pages'].get('chinese')))
    html = html.replace('__COPILOT__', safe_json(extension)).replace('__REPEAT__', safe_json(flip_rates))
    html = html.replace('__OPENROUTER__', safe_json(openrouter))
    # OpenRouter slugs are shown with the name of the public run of the same release.
    run_names = {m['key']: m['id'] for m in payload['models']}
    html = html.replace('__OPENROUTER_NAMES__', safe_json({slug: run_names[key] for slug, key in ZH_OPENROUTER_RUNS.items()}))
    copilot_runs = {m['id']: m['key'] for m in payload['models'] if m['source'] == 'copilot'}
    names = ({name: PAGE_RUNS[name] for name in obj['results']} | {slug: copilot_runs[slug] for slug in extension['design']['models']}
             | ZH_OPENROUTER_RUNS)
    html = html.replace('__MODEL_LABELS__', model_labels(payload, names))
    for tag, asset in [('STYLE', 'style.css'), ('MARK', 'mark.svg'), ('SORT', 'sort.js'), ('MODEL_LABEL', 'model-label.js'), ('PROGRESS', 'progress.js'), ('ZH_ROWS', 'zh-rows.js'), ('WIP_JS', 'wip.js'), ('WIP', 'wip.html'), ('SCRIPT', 'chinese.js')]:
        html = html.replace(f'__{tag}__', (web / asset).read_text(encoding='utf-8'))
    for tag, file in [('GITHUB', base/'assets/github/mark.svg'), ('SOUND', web/'nuh-uh.mp3'), ('ICON', web/'favicon.svg')]:
        html = html.replace(f'__{tag}__', base64.b64encode(file.read_bytes()).decode('ascii'))
    html = html.replace('__BILINGUAL__', data.replace('<', '\\u003c'))
    (site / 'chinese.html').write_text(html, encoding='utf-8')
    if site.resolve() != base:
        (site / 'intentbench-zh.json').write_text(data, encoding='utf-8')
        (site / 'data').mkdir(exist_ok=True)
        (site / 'data/zh-copilot.json').write_bytes(extension_file.read_bytes())
        (site / 'data/zh-openrouter.json').write_bytes(openrouter_file.read_bytes())


def export_judge(site: Path, base: Path, payload: dict[str, Any]) -> None:
    """Standalone label explorer. Never embed an inference journal or an evidence quote."""
    web = base / 'web'
    file = base / 'data/judge32.json'
    panel = json.loads(file.read_text(encoding='utf-8'))
    if panel['version'] != '3.2' or len(panel['rows']) != 8010:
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
    html = fill_slots((web / 'judge32.html').read_text(encoding='utf-8'), {k: f'{v:,}' for k, v in counts.items()})
    html = html.replace('__VETTING__',(web / 'vetting.html').read_text(encoding='utf-8'))
    html = html.replace('__VET_SCRIPT__',(web / 'vetting.js').read_text(encoding='utf-8'))
    html = html.replace('__READING_CSS__',(web / 'reading.css').read_text(encoding='utf-8'))
    for tag, asset in [('STYLE', 'style.css'), ('PANEL', 'judge32.css'), ('MARK', 'mark.svg'), ('SORT', 'sort.js'), ('MODEL_LABEL', 'model-label.js'), ('GROUPS', 'groups.js'), ('PROGRESS', 'progress.js'), ('VERSIONS', 'judge-versions.js'), ('WIP_JS', 'wip.js'), ('WIP', 'wip.html'), ('SCRIPT', 'judge32.js')]:
        html = html.replace(f'__{tag}__', (web / asset).read_text(encoding='utf-8'))
    for tag, asset_path in [('GITHUB', base/'assets/github/mark.svg'), ('SOUND', web/'nuh-uh.mp3'), ('ICON', web/'favicon.svg')]:
        html = html.replace(f'__{tag}__', base64.b64encode(asset_path.read_bytes()).decode('ascii'))
    safe = json.dumps(panel, ensure_ascii=False, separators=(',', ':'), allow_nan=False).replace('<', '\\u003c')
    (site / 'judge32.html').write_text(html.replace('__PANEL_DATA__', safe), encoding='utf-8')
    if site.resolve() != base:
        (site / 'data').mkdir(exist_ok=True)
        (site / 'data/judge32.json').write_bytes(file.read_bytes())
        (site / 'data/vetting.json').write_bytes(vetting.read_bytes())
        (site / 'doc').mkdir(exist_ok=True)
        (site / 'doc/FUTURE_IDEAS.md').write_bytes((base / 'doc/FUTURE_IDEAS.md').read_bytes())


def export_politics(site: Path, base: Path, payload: dict[str, Any]) -> None:
    """Politics and Chinese page. Embeds only the sanitized release written by bench.politics_release."""
    web = base / 'web'
    file = base / 'data/politics.json'
    release = json.loads(file.read_text(encoding='utf-8'))
    check_release(release)
    if len(release['routes']) != 26 or len(release['languages']) != 4:
        raise ValueError('Unexpected politics release')
    html = (web / 'politics.html').read_text(encoding='utf-8')
    # The six original routes have pilot entries; the other Copilot routes use the public Copilot run.
    copilot_runs = {m['id']: m['key'] for m in payload['models'] if m['source'] == 'copilot'}
    names = {r['id']: PAGE_RUNS.get(r['id']) or copilot_runs[r['id']] for r in release['routes']}
    html = html.replace('__MODEL_LABELS__', model_labels(payload, names))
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
        for field in ('aa', 'aaSlug', 'aaMode', 'aaEfforts', 'aa502Slug', 'aa502Mode'):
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
    # Only self-contained data and script tags. External source links are user-initiated.
    html = html.replace(
        "<head>",
        """<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; base-uri 'none'; form-action 'none'">""",
    )
    html = html.replace(
        "<footer>",
        """<footer>
    <p><a href="https://github.com/theontho/intentbench-explorer">Repository</a> · <a href="https://github.com/theontho/intentbench-explorer/tree/main/dataset">Download the dataset</a> · <a href="scores.csv.zst" download>Download counts (.csv.zst)</a> · <a href="https://github.com/theontho/intentbench-explorer/blob/main/LICENSE">MIT license</a> · <a href="NOTICE.txt">Third-party notices</a></p>""",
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
    (site / "methods.html").write_text(
        render_methods(payload, public=True), encoding="utf-8"
    )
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
