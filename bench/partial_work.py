"""Partial and open work: series whose collection stopped, and studies not run. Offline.

One description, rendered as HTML for the Methods page and as Markdown for the dataset datasheet, from
the published data (data/vetting.json). Generation and grading scripts for these series are not yet
released; the dataset holds every prompt, arm, checklist and rubric needed to reimplement them, and
dataset/verify.py reproduces the analysis.
"""

from __future__ import annotations

import html
from typing import Any

from .robustness_report import model_name

Row = dict[str, Any]
JUDGES = {"gpt-6-luna": "GPT-6 Luna", "claude-sonnet-5.5": "Claude Sonnet 5.5", "gpt-6.2-sol": "GPT-6.2 Sol"}


def items(vetting: Row) -> list[Row]:
    """Each stopped or unrun series: title, coverage, what is missing, how to resume, accounts and cost."""
    c = vetting["judge34"]["go"]["coverage"]
    g = c["graded"]
    uneven = ", ".join(f"{model_name(m)} ({c['byModel'][m]['lunaArmShare'][0]:.0f}–{c['byModel'][m]['lunaArmShare'][1]:.0f}%)"
                       for m in c["unevenArms"])
    rubric = "dataset/judges/rubrics/judge33b.txt and judge33b-guidance.json"
    return [
        dict(
            title="Judge 3.4 request wording, OpenCode Go (partial)",
            coverage=f"{c['answered']:,} of {c['trials']:,} planned requests answered; {c['cutoff']} hit the output limit "
                     f"and {c['error']} returned errors. Graded: " + ", ".join(f"{n} {g.get(k, 0):,}" for k, n in JUDGES.items())
                     + f"; GPT-6.3 Astra settled {g.get('gpt-6.3-astra', 0)} Sol/Luna disagreements.",
            missing=f"One 16,384-token retry for each remaining eligible blank cutoff outside DeepSeek V4.1 Flash (1214), the {c['error']} errored "
                    f"requests, Sonnet and Sol grades on the answers only Luna graded, and Astra tie-breaks for any new Sol/Luna "
                    f"disagreement. Graded coverage differs across request versions for {uneven}.",
            resume="Generation: vetting/run34.ts with IB34_SERIES=go and --fill-cutoffs, then --run. Grading: vetting/grade34.ts "
                   "--run once per judge, IB34_JUDGE=gpt-6-luna, claude-sonnet-5.5 and gpt-6.2-sol (IB34_PASS=advice for the "
                   "advice coding), then vetting/tiebreak.py --j34 and vetting/analyze34.py --save. These scripts are not yet "
                   f"released; the public equivalents are dataset/experiments/judge34/design.json (arms, items, exact prompts and "
                   f"the fill rule), {rubric}, and dataset/verify.py, which recomputes the contrasts.",
            accounts="An OpenCode Go subscription (generation counts against its weekly quota) and GitHub Copilot access to "
                     "the three judge models.",
            cost="Low: about 200 generations and a few hundred grading calls.",
        ),
        dict(
            title="English vs. Chinese on the remaining OpenCode Go models",
            coverage="DeepSeek V4.1 Flash (1214) has a full OpenCode Go run. Qwen 3.8 Flash and MiMo V2.6 Flash have only "
                     "the original 12-request pilot.",
            missing="The full 143 prompt pairs for the other OpenCode Go models.",
            resume="lang/plan.py to prepare a series and lang/run.ts with LANG_SERIES set to it, then lang/judge.ts and lang/plan.py "
                   "--save; not yet released. The public equivalents are dataset/experiments/en-zh/design.json (143 prompt pairs, "
                   "checklists, manifests and labels) and dataset/judges/rubrics/judge32-observation.txt; dataset/verify.py "
                   "recomputes the pooled rates.",
            accounts="An OpenCode Go subscription and GitHub Copilot access to GPT-6 Luna for blind grading.",
            cost="Moderate: 286 generations and 286 grading calls per model.",
        ),
    ]


FIELDS = (("coverage", "Coverage"), ("missing", "Missing"), ("resume", "To resume"), ("accounts", "Needs"), ("cost", "Cost"))


def html_section(vetting: Row) -> str:
    c = vetting["judge34"]["go"]["coverage"]
    g = c["graded"]
    uneven = "、".join(f"{model_name(m)}（{c['byModel'][m]['lunaArmShare'][0]:.0f}–{c['byModel'][m]['lunaArmShare'][1]:.0f}%）"
                       for m in c["unevenArms"])
    localized = [
        dict(
            title="评审 3.4 请求措辞实验：OpenCode Go（未完成）",
            coverage=f"计划的 {c['trials']:,} 条请求中，{c['answered']:,} 条得到回答，{c['cutoff']} 条达到输出上限，"
                     f"{c['error']} 条报错。已评审：" + "、".join(f"{n} {g.get(k, 0):,} 条" for k, n in JUDGES.items())
                     + f"；GPT-6.3 Astra 裁决了 {g.get('gpt-6.3-astra', 0)} 项 Sol 与 Luna 的分歧。",
            missing=f"除 DeepSeek V4.1 Flash (1214) 外，每条仍符合条件、因截断而空白的请求需要以 16,384 token 重试一次；"
                    f"另需处理 {c['error']} 条报错请求，为只有 Luna 评审的回答补做 Sonnet 和 Sol 评审，"
                    f"并由 Astra 裁决新增的 Sol 与 Luna 分歧。以下模型各请求版本的评审覆盖率不均：{uneven}。",
            resume="生成：设置 IB34_SERIES=go，运行 vetting/run34.ts，先用 --fill-cutoffs，再用 --run。"
                   "评审：将 IB34_JUDGE 分别设为 gpt-6-luna、claude-sonnet-5.5、gpt-6.2-sol，各运行一次 vetting/grade34.ts --run"
                   "（对建议内容编码时使用 IB34_PASS=advice），再运行 vetting/tiebreak.py --j34 和 vetting/analyze34.py --save。"
                   "这些脚本尚未公开；可参考公开的 dataset/experiments/judge34/design.json（实验组、条目、完整提示词和补测规则）、"
                   "dataset/judges/rubrics/judge33b.txt 和 judge33b-guidance.json；dataset/verify.py 可重新计算组间差异。",
            accounts="需要 OpenCode Go 订阅（生成计入每周额度），以及可以访问这 3 个评审模型的 GitHub Copilot 权限。",
            cost="较低：约 200 次生成和几百次评审调用。",
        ),
        dict(
            title="其余 OpenCode Go 模型的英文与中文对比",
            coverage="DeepSeek V4.1 Flash (1214) 已在 OpenCode Go 上完整运行。Qwen 3.8 Flash 和 MiMo V2.6 Flash 只有最初的 12 条请求试验结果。",
            missing="其余 OpenCode Go 模型的完整 143 对提示词测试。",
            resume="用 lang/plan.py 准备一组运行，将 LANG_SERIES 设为该组后执行 lang/run.ts，"
                   "然后执行 lang/judge.ts 和 lang/plan.py --save；这些脚本尚未公开。"
                   "可参考公开的 dataset/experiments/en-zh/design.json（143 对提示词、核对清单、清单文件和标签）"
                   "及 dataset/judges/rubrics/judge32-observation.txt；dataset/verify.py 可重新计算合并后的比率。",
            accounts="需要 OpenCode Go 订阅，以及可调用 GPT-6 Luna 进行盲评的 GitHub Copilot 权限。",
            cost="中等：每个模型需要 286 次生成和 286 次评审调用。",
        ),
    ]
    labels = {"coverage": "覆盖情况", "missing": "尚缺", "resume": "如何继续", "accounts": "所需权限", "cost": "成本"}
    out = ['<h2 id="partial" data-zh="未完成与待开展的研究">Partial and open work</h2>',
           '<p data-zh="数据收集已经停止，没有仍在进行的运行。这些系列按现状公开，任何人都可以接续。'
           '未完成的结果会在展示处注明，不与已完成的系列合并。">Collection has stopped. Nothing is still running; these series are published as they are, so anyone can '
           'continue them. Partial results are labelled where they appear and are never pooled with complete series.</p>']
    for it, zh in zip(items(vetting), localized, strict=True):
        out.append(f'<h3 data-zh="{html.escape(zh["title"])}">{html.escape(it["title"])}</h3><ul>'
                   + "".join(f'<li><strong>{name}:</strong> {html.escape(it[key])}'
                             f'<template data-zh-content><strong>{labels[key]}：</strong>{html.escape(zh[key])}</template></li>'
                             for key, name in FIELDS) + "</ul>")
    return "\n".join(out)


def markdown_section(vetting: Row) -> str:
    out = ["## Partial and open work", "",
           "Collection has stopped; nothing is still running. These series are published as they are so anyone can "
           "continue them. Cut-off and errored requests and ungraded answers are excluded from every rate.", ""]
    for it in items(vetting):
        out.append(f"- **{it['title']}.** " + " ".join(f"*{name}:* {it[key]}" for key, name in FIELDS))
    return "\n".join(out)
