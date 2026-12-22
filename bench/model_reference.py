"""Offline crosswalk for the public Artificial Analysis Intelligence Index, not an IntentBench metric."""

from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
LAB_ASSETS = ROOT / "assets/labs"
# MIT-licensed LobeHub icons, commit c71762f85b4eb965f369de91a1063cd5cebbd623.
LAB_MARKS = {
    "Subquadratic": "subquadratic",  # Vectorized from the supplied wordmark, not LobeHub.
    "Anthropic": "anthropic",
    "OpenAI": "openai",
    "Google": "google-color",
    "Microsoft AI": "microsoft-color",
    "Meta": "meta-color",
    "xAI": "xai",
    "Alibaba Qwen": "alibaba-color",
    "Moonshot Kimi": "moonshot",
    "StepFun": "stepfun-color",
    "Tencent Hunyuan": "tencent-color",
    "Zhipu GLM": "zhipu-color",
    "NVIDIA": "nvidia-color",
    "Liquid AI": "liquid",
    "DeepSeek": "deepseek-color",
    "Xiaomi": "xiaomimimo",
    "Reflection": "reflection-color",
    "Meituan": "longcat-color",
    "MiniMax": "minimax-color",
    "Thinking Machines": "thinkingmachines",  # Monochrome shape from the lab favicon.
    "Recursive": "recursive.png",  # Official favicon, used as an alpha mask.
}


def lab_logos() -> dict[str, str]:
    return {
        lab: ('data:image/png;base64,' if slug.endswith('.png') else 'data:image/svg+xml;base64,')
        + base64.b64encode((LAB_ASSETS / (slug if slug.endswith('.png') else f'{slug}.svg')).read_bytes()).decode('ascii')
        for lab, slug in LAB_MARKS.items()
    }


# https://livebench.ai/data/20261216/table.csv — individual suites, not a derived average.
LIVEBENCH: dict[str, dict[str, float]] = json.loads(
    (ROOT / "data/livebench_20261216.json").read_text()
)
# https://www.vals.ai/benchmarks/vals_index — v2.3, Dec 15 2026. No preview substitutions.
VALS = {
    "gpt63_astra": 71.74,
    "fable": 70.35,
    "gemini_4_neon": 69.76,
    "sonnet_5_5": 69.67,
    "gemini_4_carbon": 69.27,
    "opus": 68.60,
    "gemini_4_hydrogen": 67.30,
    "gpt62_astra": 66.91,
    "gpt62_sol": 65.00,
    "muse_wonder": 63.27,
    "minimax_m4": 61.90,
    "muse_ember_1_1": 61.72,
    "deepseek_v41_flash_1214": 61.46,
    "kimi_k31_pro": 61.15,
    "gpt61_terra": 59.84,
    "deepseek_flash": 59.70,
    "muse_ember": 58.41,
    "haiku_5_5": 57.18,
    "glm_5_4": 56.09,
    "inkling_2_small": 54.39,
    "minimax_m31_flash": 51.88,
    "kimi_k3": 51.15,
    "glm_5_3_flash": 49.57,
    "muse_spark_open": 45.58,
    "beam_1_0": 41.65,
    "nemotron_35": 29.68,
}
# AA v5.1 per release: slug, rounded headline score and mode, efforts (score per reasoning
# setting AA lists), single (one reasoning variant without an effort level) and source.
AA_BOARD = json.loads((ROOT / 'data/aa_20261219.json').read_text(encoding='utf-8'))
AA_SUPPLEMENT = json.loads((ROOT / 'data/aa_20261222.json').read_text(encoding='utf-8'))
if AA_SUPPLEMENT['version'] != AA_BOARD['version'] or AA_BOARD['models'].keys() & AA_SUPPLEMENT['models'].keys():
    raise ValueError("AA supplement must add distinct releases of the same index version")
AA_BOARD['models'].update(AA_SUPPLEMENT['models'])
AA_DATE = f"{AA_BOARD['date']} / {AA_SUPPLEMENT['date']}"
# BenchLeader, All AI models, 18 Dec 2026, https://www.benchleader.com/models
# Index v1.8 (CC BY 4.0). Highest indexed configuration for the named release.
BENCHLEADER: dict[str, dict[str, str | float]] = json.loads(
    (ROOT / 'data/benchleader_20261218.json').read_text()
)
# Country of the developer company, not the provider, training location or deployment.
LAB_COUNTRY = {
    **dict.fromkeys(
        (
            "Anthropic",
            "OpenAI",
            "Google",
            "Subquadratic",
            "Microsoft AI",
            "Meta",
            "xAI",
            "NVIDIA",
            "Reflection",
            "Thinking Machines",
            "Recursive",
            "Liquid AI",
        ),
        "US",
    ),
    **dict.fromkeys(
        (
            "MiniMax",
            "Zhipu GLM",
            "Tencent Hunyuan",
            "Xiaomi",
            "DeepSeek",
            "Alibaba Qwen",
            "StepFun",
            "Meituan",
            "Moonshot Kimi",
        ),
        "CN",
    ),
}
# Archived AA v5.0.2 board (Dec 18), kept separate from v5.1 and never mixed into its rows.
# Same fields as data/aa_20261219.json. Do not substitute similarly named versions
# (e.g. Qwen3.8 Flash Next or Max 0902).
AA_502_BOARD = json.loads((ROOT / 'data/aa502_20261218.json').read_text(encoding='utf-8'))
ROUTER_LABS = {
    "anthropic/claude-opus-5.5": ("Anthropic", "opus"),
    "recursive/flint-v1.1:free": ("Recursive", "flint_v1_1_free"),
    "liquid/lfm-3-1.7b:free": ("Liquid AI", "lfm3_1_7b"),
    "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free": (
        "NVIDIA",
        "nemotron_nano_omni",
    ),
    "nvidia/nemotron-3.5-lightning:free": ("NVIDIA", "nemotron_35_lightning_free"),
}


# AI Coding Daily, 2026-12-15 leaderboard. Only explicitly High rows, points / 100.
# Keep this separate from general-purpose capability scores and percent correct.
CODING_DAILY_HIGH = {
    "gpt63_astra": 89.18,
    "gpt62_astra": 87.88,
    "gpt62_sol": 87.71,
    "opus": 83.99,
    "gemini_4_neon": 83.11,
    "sonnet_5_5": 82.43,
    "gemini_4_hydrogen": 81.29,
    "kimi_k31_pro": 77.15,
    "mai_code_2": 76.72,
    "grok_4_7": 73.41,
    "qwen4_max": 73.25,
    "deepseek_v41_flash_1214": 72.56,
    "haiku_5_5": 72.21,
    "subq_savant_1_4": 71.11,
    "deepseek_flash": 69.33,
    "minimax_m4": 67.06,
    "gpt6_luna": 66.88,
    "gpt61_terra": 66.14,
    "glm_5_3": 66.01,
    "mimo_v26_flash": 65.89,
    "mimo_v26_pro": 64.37,
    "glm_5_4": 63.45,
    "hy4_flash": 62.88,
    "hy4": 55.69,
    "deepseek_pro": 54.38,
    "mai_code_2_flash": 47.83,
    "nemotron_35": 33.38,
}


# Reasoning effort ladder shared by runs and AA variants; "off" is AA's Non-reasoning variant.
# A run with a known effort uses AA's score at that level, or at a measured level one step
# away (the lower one on a tie). Steps count over the tiers AA lists for the release, measured
# or not, with the run's own level slotted in; this global ladder applies when they are unknown.
# An Off run only takes Non-reasoning or Minimal; a reasoning run never takes Non-reasoning.
AA_EFFORTS = ("off", "minimal", "low", "medium", "high", "xhigh", "max")
AA_LEVEL_LABELS = {"off": "Non-reasoning", "minimal": "Minimal", "low": "Low", "medium": "Medium",
                   "high": "High", "xhigh": "Xhigh", "max": "Max"}
AA_SINGLE_SETTING = "AA single setting, effort not stated"


RUN_EFFORT_LEVELS = (*AA_EFFORTS, "default", "unknown")
EFFORT_CONFIDENCE = ("high", "medium-high", "medium", "low")


def load_run_efforts(path: Path = ROOT / "data/run_efforts.json") -> dict[str, dict[str, str | None]]:
    """Reasoning effort per run key: effort, confidence and a one-line basis. Default means
    reasoning on at an undisclosed level; Unknown (published runs) has no confidence."""
    runs = json.loads(path.read_text(encoding="utf-8"))["runs"]
    for key, run in runs.items():
        if set(run) != {"effort", "confidence", "basis"} or run["effort"] not in RUN_EFFORT_LEVELS:
            raise ValueError(f"Invalid reasoning effort for {key}")
        if (run["confidence"] is None) != (run["effort"] == "unknown") or (
            run["confidence"] is not None and run["confidence"] not in EFFORT_CONFIDENCE
        ):
            raise ValueError(f"Invalid effort confidence for {key}")
        if not isinstance(run["basis"], str) or not run["basis"].strip() or "\n" in run["basis"]:
            raise ValueError(f"Effort basis must be one line for {key}")
    return runs


RUN_EFFORTS = load_run_efforts()


def effort_score(
    levels: dict[str, int], effort: str, tiers: list[str] | None = None
) -> tuple[int, str] | None:
    """Score and label for a run's effort, e.g. (25, 'Low') or (54, 'Xhigh; High not measured')."""
    listed = set(AA_EFFORTS if tiers is None else tiers) | set(levels) | {effort}
    ladder = [level for level in AA_EFFORTS if level in listed]
    allowed = {"off", "minimal"} if effort == "off" else set(AA_EFFORTS) - {"off"}
    want = ladder.index(effort)
    near = sorted(
        (abs(ladder.index(level) - want), ladder.index(level), level)
        for level in levels
        if level in allowed
    )
    if not near or near[0][0] > 1:
        return None
    distance, _, level = near[0]
    label = AA_LEVEL_LABELS[level]
    if distance:
        tie = len(near) > 1 and near[1][0] == distance
        label += f"; {AA_LEVEL_LABELS[effort]} not measured" + (", tie, lower level used" if tie else "")
    return levels[level], label


def aa_score(row: dict[str, Any] | None, effort: str | None) -> tuple[str, int, str] | None:
    """One AA version's (slug, score, label) for a run. Default or unknown effort keeps the
    headline score; a known effort snaps within this version only. An Off run never takes a
    reasoning score other than Minimal. A reasoning run whose release has one AA reasoning
    variant without an effort level keeps that score, labelled as such."""
    if row is None:
        return None
    slug, score, mode = str(row["slug"]), int(row["score"]), str(row["mode"])
    if effort not in AA_EFFORTS:
        return slug, score, f"{mode} · AA headline setting"
    efforts, tiers = row.get("efforts") or {}, row.get("tiers")
    found = effort_score(efforts, effort, tiers)
    if found:
        return slug, *found
    if effort != "off" and row.get("single"):
        return slug, score, AA_SINGLE_SETTING
    return None


# Run settings in a run key, not parts of the release name. Same rule as web/groups.js.
# "aa_" marks an AA-matched run: the default run's key with the effort AA measured. It may
# precede a route prefix (aa_build_grok_4_7), so both are removed.
AA_PREFIX = "aa_"
ROUTE_PREFIXES = ("router_", "direct_", "agy_", "build_")
EFFORT_SUFFIXES = ("_high", "_max")


def release_key(run_key: str) -> str:
    """Release a run measured: drop the AA-matched and route prefixes and the Copilot "_live"
    suffix. An effort suffix counts only after a prefix, so qwen4_max and qwen3_8_max stay
    release names."""
    key = run_key.removeprefix(AA_PREFIX)
    prefix = next((p for p in ROUTE_PREFIXES if key.startswith(p)), "")
    release = key.removeprefix(prefix).removesuffix("_live")
    if (prefix or key != run_key) and release.endswith(EFFORT_SUFFIXES):
        release = release.rsplit("_", 1)[0]
    return release


def reference(family: str, run_key: str, effort: str | None = None) -> dict[str, object]:
    """External scores for a run's release at its reasoning effort (see aa_score). Combined
    AA falls back to v5.0.2, at the same effort rule, only where v5.1 has no score."""
    release = release_key(run_key)
    match = aa_score(AA_BOARD["models"].get(release), effort)
    archived = aa_score(AA_502_BOARD["models"].get(release), effort)
    bench = BENCHLEADER.get(release)
    return {
        'benchLeader': bench,
        "capabilities": {
            'aa502': archived[1] if archived else None,
            'aa_combined': match[1] if match else archived[1] if archived else None,
            'benchleader': bench['score'] if bench else None,
            "vals": VALS.get(release),
            "coding_daily": CODING_DAILY_HIGH.get(release),
            **LIVEBENCH.get(release, {}),
        },
        "country": LAB_COUNTRY.get(family),
        "aa": match[1] if match else None,
        "aaDate": AA_SUPPLEMENT["date"] if release in AA_SUPPLEMENT["models"] else AA_BOARD["date"],
        "aaSlug": match[0] if match else None,
        "aaMode": match[2] if match else None,
        'aaEfforts': AA_BOARD['models'].get(release, {}).get('efforts'),
        'aa502Slug': archived[0] if archived else None,
        'aa502Mode': archived[2] if archived else None,
    }
