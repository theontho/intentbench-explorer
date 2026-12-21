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
    b = vetting["judge34Build"]
    uneven = ", ".join(f"{model_name(m)} ({c['byModel'][m]['lunaArmShare'][0]:.0f}–{c['byModel'][m]['lunaArmShare'][1]:.0f}%)"
                       for m in c["unevenArms"])
    rubric = "dataset/judges/rubrics/judge33b.txt and judge33b-guidance.json"
    return [
        dict(
            title="Judge 3.4 request wording, OpenCode Go (partial)",
            coverage=f"{c['answered']:,} of {c['trials']:,} planned requests answered; {c['cutoff']} stopped at the 4,096-token "
                     f"cutoff and {c['error']} returned errors. Graded: " + ", ".join(f"{n} {g.get(k, 0):,}" for k, n in JUDGES.items())
                     + f"; GPT-6.3 Astra settled {g.get('gpt-6.3-astra', 0)} Sol/Luna disagreements.",
            missing=f"Retries of the {c['cutoff']} cut-off requests at 16,384 tokens (the Copilot series' rule), the {c['error']} errored "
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
            title="Judge 3.4 request wording, Grok Build (started, not completed)",
            coverage=f"{b['attempted']} of {b['trials']} requests attempted ({b['answered']} answered, {b['cutoff']} cut off at the step "
                     f"limit, {b['error']} transport errors), none graded. No rates are published.",
            missing=f"The other {b['trials'] - b['attempted']} requests and every grade.",
            resume="The Grok Build answers came from a task runner for the CLI that is not yet released; eval/run_grok_build.ts "
                   "is the public Grok Build runner for the main benchmark and shows the CLI settings. Grading and analysis as for "
                   f"OpenCode Go, with the same design.json and {rubric}.",
            accounts="A Grok Build subscription for generation and GitHub Copilot access to the judge models.",
            cost="Low to moderate: 333 CLI requests on a subscription and about 1,000 grading calls.",
        ),
        dict(
            title="English vs. Chinese on the OpenCode Go Chinese-lab models (not run)",
            coverage="Not run. The English vs. Chinese study covers 22 Copilot models, six OpenRouter models and Grok 4.7 on Grok "
                     "Build; the original 12-request pilot is the only data for the OpenCode Go models.",
            missing="All 143 prompt pairs for each OpenCode Go model.",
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
    out = ['<h2 id="partial">Partial and open work</h2>',
           '<p>Collection has stopped. Nothing is still running; these series are published as they are, so anyone can '
           'continue them. Partial results are labelled where they appear and are never pooled with complete series.</p>']
    for it in items(vetting):
        out.append(f"<h3>{html.escape(it['title'])}</h3><ul>"
                   + "".join(f"<li><strong>{name}:</strong> {html.escape(it[key])}</li>" for key, name in FIELDS) + "</ul>")
    return "\n".join(out)


def markdown_section(vetting: Row) -> str:
    out = ["## Partial and open work", "",
           "Collection has stopped; nothing is still running. These series are published as they are so anyone can "
           "continue them. Cut-off and errored requests and ungraded answers are excluded from every rate.", ""]
    for it in items(vetting):
        out.append(f"- **{it['title']}.** " + " ".join(f"*{name}:* {it[key]}" for key, name in FIELDS))
    return "\n".join(out)
