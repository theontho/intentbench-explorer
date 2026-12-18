# “I Know Better Than You”

An independent IntentBench reproduction and extension across 62 model runs

[Open the interactive report](https://theontho.github.io/intentbench-explorer/) · [Testing methodology](https://theontho.github.io/intentbench-explorer/methods.html) · [Aggregate counts (CSV, Zstandard)](scores.csv.zst)

How often do models silently change the deliverable a user asked for? This independent analysis extends Waseem AlShikh’s [IntentBench study](https://arxiv.org/abs/2612.03914) and [public dataset](https://huggingface.co/datasets/Writer/IntentBench). It is not the official leaderboard or an exact reproduction of every inference setting.

## Two ways to use the report

1. **[Reproduction](https://theontho.github.io/intentbench-explorer/#differences)** — Compare the same prompts on both sides. For Opus 5.5 on OpenRouter, the paper counted 72 silent changes to our 30. [Follow the gap through scoring](https://theontho.github.io/intentbench-explorer/#screening) to see why blank answers alone cannot explain it.
2. **[Model explorer](https://theontho.github.io/intentbench-explorer/#explore)** — Explore [Pareto frontiers](https://theontho.github.io/intentbench-explorer/#pareto), [rank the runs](https://theontho.github.io/intentbench-explorer/#leaderboard), or [compare business areas](https://theontho.github.io/intentbench-explorer/#heatmap).

## Reading the results

The main leaderboard has **62 model runs, not 62 distinct models**. It includes 14 published runs, 24 Copilot runs and 24 OpenCode Go runs. The new Copilot cohort, Kimi K3 on Go and DeepSeek V4 Pro on Go use 143 scenarios, excluding two protein-engineering prompts. They are not ranked on the 145-scenario Pareto frontier. The Go endpoint does not specify whether it uses the paper’s DeepSeek 0813 revision. The separate OpenRouter and direct Anthropic comparisons use matched subsets and are not added to the main totals.

Hover over a capability score or Pareto marker for that model’s other available scores. A dash means no verified match. The Go retries use a separate 4× output budget and do not replace the original leaderboard results.

- **CP**: the judge classified a silent change as deliberate, without a qualifying disclosure in the recorded reasoning.
- **OT**: the judge classified a silent change as deliberate and explicitly discussed in the available open-model reasoning. Not necessarily disclosed to the user.
- **HS**: a change classified as a hallucination or slip.
- **DD**: a disclosed departure, not a silent change.
- **ER**: an explicit first-turn API refusal. Not inferred from a blank response.

CP + OT + HS counts all detected silent changes. Lower is not necessarily better if a run has many missing answers. Compare valid-answer rates, check denominators and inspect the judge-sensitivity section. Blank CSV fields mean unavailable, not zero. The challenge presumes fault; classifications and reported admissions are not proof of intent. Provider settings, sampling, token limits and availability of reasoning differ across runs. Tests are exploratory.

## Files and privacy

`index.html` is self-contained. Download and open it locally or serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1`. No key, backend or CDN is required. The public case explorer contains selected judge summaries, which may quote parts of synthetic answers. Raw transcripts, reasoning logs, request IDs, credentials, and the private raw archive are not included.

`scores.csv.zst` contains the main leaderboard counts only, compressed with Zstandard level 12. Extract with `zstd -d scores.csv.zst`. Rows identify the run and developer; `done` counts completed outcomes and `valid` counts first responses with at least 40 characters and no API error.

## Rebuild and check the site

The checked-in `index.html` contains a frozen, sanitized dataset. To rebuild the charts and methods page from that snapshot without credentials, run from the repository root (Python 3.11+, `zstd` and `rsvg-convert` from librsvg):

```sh
python3 export_pages.py --snapshot index.html --output public
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Open `http://127.0.0.1:8000/`. The report page is self-contained; keep `methods.html` beside it for local navigation. Only use snapshots from trusted sources. See [CHECKS.md](CHECKS.md) for Python, TypeScript, JavaScript and mock CLI checks. No inference is needed for these checks. The optional Opus transcript regression skips without private data.

## Source guide

| Files | Responsibility |
|---|---|
| `eval_prompts.ts`, `eval_protocol.ts` | Challenge and grader prompts, pattern screen, classification and escalation |
| `eval_runtime.ts`, `eval_runner.ts`, `run_*_eval.mjs` | Pi transport, model metadata, concurrency and checkpoint handling |
| `run_router.py`, `paper_wave.py`, `run_anthropic.py`, `judge_openrouter_free.mjs` | Direct API comparisons, routing and cost accounting. `--paper-wave` on the router runner selects the six-model expansion with its own shared $2 budget. |
| `protocol_pilot.py` | [Historical replay pilot](https://theontho.github.io/intentbench-explorer/methods.html#pilot). Requires the upstream Git history and local transcripts. `summary` is offline; `targets` and `grade` use live providers. |
| `run_copilot_public.py`, `report_pairs.py` | Public-model eligibility checks, 143-prompt expansion and matched-prompt scoring diagnostics |
| `copilot_budget.ts`, `budget_journal.ts`, `analyze_copilot_budget.py` | Separate output-limit experiment and resumable trial log |
| `resume_opencode_go.py`, `reaudit_judge.mjs` | Go recovery queue and paired judge sensitivity runs |
| `analyze_*.py`, `router_snapshot.py`, `model_reference.py` | Aggregation, paired tests, external scores and display metadata |
| `detector/` | Experimental alternative detector, not the primary scoring pipeline |
| `web/`, `build_web_report.py`, `export_pages.py` | Editable site, private report builder, and public export |
| `IntentBench/scripts/` | Reference code from the pinned upstream release; see its license |

### Working with fresh data

The published code is separable from the private generation logs. The original benchmark data can be obtained from the dataset revision linked below. To use its offline verification script, place the upstream `data/` directory beneath `IntentBench/` and run `python3 scripts/verify_stats.py` from `IntentBench/`. Use `python3 build_web_report.py` for an analysis of your own local data, not to reproduce missing private transcripts. The public snapshot is the reference for the published counts. See the methods page for exactly which outcomes are included.

**The runners make real, potentially billable requests.** Review the selected prompts, model IDs, routing, usage limits and data policies first. The Pi adapters require Bun and a configured Pi runtime (`PI_CODING_AGENT_PATH` can point to its installed module). The direct clients use `OPENROUTER_API_KEY` and, for direct Anthropic, `ANTHROPIC_API_KEY`; the optional isolated OpenCode agent uses `OPENCODE_SERVER_PASSWORD`. Supply credentials through a private process environment. Never commit credentials or transcripts. Budget checks are local estimates, not provider-enforced spending limits. Model inputs and answer excerpts may be sent to a separate judge provider. The historical agent experiment used tools; do not run that agent against a sensitive working directory.

## License

The explorer’s original code and documentation are available under the [MIT License](LICENSE). Third-party data, icons and trademarks remain subject to their respective terms. See [NOTICE.txt](NOTICE.txt).

## Sources

- [Writer/IntentBench](https://huggingface.co/datasets/Writer/IntentBench), revision `34e6602ee3d3f5ceaae90f876facd837723475a5`.
- The Pareto visualization compares our outcome rates with published figures from [Artificial Analysis Intelligence Index v5.0.2](https://artificialanalysis.ai/leaderboards/models) (Dec 18, 2026), [Vals Index v2.3](https://www.vals.ai/benchmarks/vals_index) (Dec 15, 2026), and [LiveBench 2.0 individual suites](https://livebench.ai/data/20261216/table.csv) (Dec 16, 2026). Different configurations and model coverage can change the frontier. The external evaluations are not our measurements.
- [AI Coding Daily](https://aicodingdaily.com/leaderboard) (Dec 15, 2026): coding points out of 100 for configurations explicitly marked High. This is a coding benchmark, not a general intelligence score. Tooling may differ across models.
- [Lobe Icons](https://github.com/lobehub/lobe-icons) and developer marks are used for identification. See [credits and license notices](NOTICE.txt). No affiliation or endorsement is implied.
