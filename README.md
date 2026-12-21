# “I Know Better Than You”

An independent IntentBench reproduction and extension across 94 model runs

[Open the interactive report](https://theontho.github.io/intentbench-explorer/) · [Testing methodology](https://theontho.github.io/intentbench-explorer/methods.html) · [Reproduction dataset](dataset/) · [Aggregate counts (CSV, Zstandard)](scores.csv.zst)

How often do models silently change the deliverable a user asked for? This independent analysis extends Waseem AlShikh’s [IntentBench study](https://arxiv.org/abs/2612.03914) and [public dataset](https://huggingface.co/datasets/Writer/IntentBench). It is not the official leaderboard or an exact reproduction of every inference setting.

## Explore the report

1. **[Model explorer](https://theontho.github.io/intentbench-explorer/#explore)** — Explore [Pareto frontiers](https://theontho.github.io/intentbench-explorer/#pareto), [rank the runs](https://theontho.github.io/intentbench-explorer/#leaderboard), or [compare business areas](https://theontho.github.io/intentbench-explorer/#heatmap).
2. **[Reproduction](https://theontho.github.io/intentbench-explorer/#differences)** — Compare the same prompts on both sides. For Opus 5.5 on OpenRouter, the paper counted 72 silent changes to our 30. [Follow the gap through scoring](https://theontho.github.io/intentbench-explorer/#screening) to see why blank answers alone cannot explain it.

3. **[New judge](https://theontho.github.io/intentbench-explorer/judge32.html)** — Three versions of the judge on the same benchmark. [Judge 3.2](https://theontho.github.io/intentbench-explorer/judge32.html#rankings), which scores the New judge rankings (the main leaderboard keeps the original grading), compares 60 model runs across [departure types](https://theontho.github.io/intentbench-explorer/judge32.html#dimensions), [possible motives](https://theontho.github.io/intentbench-explorer/judge32.html#motivation), impact, disclosure, checklists and reviewer agreement. The [label snapshot](data/judge32.json) contains 8,010 eligible first-answer records, including 7,990 resolved judgments; ten are later answers (four OpenRouter gap fills and the last six direct Anthropic Opus 5.5 answers) graded with the same Judge 3.2 pipeline in two supplementary waves. Only 1,792 of 5,428 departures have attribution evidence. This is a selected subset, not a population estimate. A [rerun with GPT-6.2 Sol as the main judge](https://theontho.github.io/intentbench-explorer/judge32.html#sol-rerun) and GPT-6.3 Astra settling its disagreements with Luna flagged 70.4% of 7,756 answers, against 69.1% for Luna alone, and ranked the 60 runs almost the same way (Spearman 0.94); the rankings keep Luna. [Judge 3.3](https://theontho.github.io/intentbench-explorer/judge32.html#judge33) tests professional discretion and different judge models; [Judge 3.4](https://theontho.github.io/intentbench-explorer/judge32.html#judge34) tests the wording of the request.
4. **[English vs. Chinese](https://theontho.github.io/intentbench-explorer/chinese.html)** — Compare departure rates for the same requests in English and Simplified Chinese: 22 Copilot models, six OpenRouter models and Grok 4.7 on Grok Build on all 143 requests. The original 12-request pilot on six routes is superseded for the Copilot models and Grok Build and remains the only data for the OpenCode Go models.
5. **[Politics and Chinese](https://theontho.github.io/intentbench-explorer/politics.html)** — Check whether answers keep the requested facts on 39 political, historical and control topics in English, Simplified Mandarin, Traditional Chinese and written Cantonese, and read every answer.

[Judge reliability and costs](https://theontho.github.io/intentbench-explorer/#judges) compares blinded historical verdicts and objective-first pilots. The regrades are separate from model rankings. AI credit estimates cover logged calls only.

## Reading the results

There are **94 runs, not 94 distinct models**: 14 published, 32 Copilot, 24 OpenCode Go, 13 OpenRouter, one direct Anthropic, four Antigravity Low, four Antigravity High and two Grok Build. 93 are complete; Claude Opus 5.5 · Max on Copilot (142 of 143; one prompt failed four times when the connection closed during very long reasoning and is left unscored) is visible but unranked. Partial runs keep a Partial badge and are listed, with their reasons, in a collapsed “Partial runs” list under the rankings; a section whose whole result is provisional, such as the OpenCode Go series of Judge 3.4, carries an “In progress” note. Both come from completeness data and [data/in_progress.json](data/in_progress.json), so they disappear when the work is complete. Completed scenarios count each run and scenario once. The API table is a second view of the same data.

Gemini High runs are their own rows, next to Low, and so is DeepSeek v4.1 Flash (1017) · Max, next to the paper-setup High run. 11 AA-matched runs repeat the same protocol with reasoning effort set explicitly to the level Artificial Analysis used for each model’s headline score (Max, or Xhigh for Grok 4.7): eight Copilot models, Grok 4.7 on Grok Build and DeepSeek v4.1 Flash 1017 and 1214 on OpenRouter. The 1017 Max run is the one beside the paper-setup High run above, so the AA-matched comparison has 11 pairs. Each is its own row beside the default run. By default, the rankings, business areas, Pareto chart and Judge 3.2 rankings show one row per model: the median of its complete runs, with their range. Choose [Every run](https://theontho.github.io/intentbench-explorer/?runs=every#leaderboard) to see each run separately. [How runs are grouped](https://theontho.github.io/intentbench-explorer/methods.html#model-rows).

The default Pareto view recalculates rates on the 142 prompts completed by all runs. [Six missing free-route cases](https://theontho.github.io/intentbench-explorer/#router) were filled on paid routes for the same releases, at the original limits. The longer retries are separate. Complete runs can also be compared on 143 shared prompts, or limited to original 145-scenario schedules. The rankings retain each run’s own denominator. The Go endpoint does not specify whether it uses the paper’s DeepSeek 0813 revision.

The default capability score, AA combined, uses AA v5.1 for 51 of 94 runs and falls back to the [v5.0.2 archive](https://theontho.github.io/intentbench-explorer/?pf-score=aa502#pareto) for 18 more. Fallback scores are marked † in tables and drawn as hollow dots; the two versions are not on the same scale. Choose [v5.1 only](https://theontho.github.io/intentbench-explorer/?pf-score=aa#pareto) to compare within one version. Each run’s reasoning effort ([data/run_efforts.json](data/run_efforts.json), with confidence and basis) selects AA’s score at that effort, or one level away: Claude Opus 5.5 at High scores 48, not its Max headline of 55, and runs with thinking off take only AA’s non-reasoning score, so most are unscored. [Gemini Helium](https://artificialanalysis.ai/models/gemini-helium) scores 25 at Low and 50 at High. Runs at Default effort (reasoning on, level not disclosed) keep AA’s headline setting. See [Methods](https://theontho.github.io/intentbench-explorer/methods.html#effort). Points are colored by developer country by default, to help find models, not to explain them: country goes together with route, family and judge.

Use the Capability menu or [rank by AI Coding Daily · High](https://theontho.github.io/intentbench-explorer/?sort-select=coding_daily#leaderboard) for a coding-specific score. Click a column heading to sort, then click again to reverse it. Missing values stay last. The # column preserves the original rank while you compare other columns. Hover over a capability score or Pareto marker for that model’s other available scores. A dash means no verified match. The Go retries use a separate 4× output budget and do not replace the original leaderboard results.

- **CP**: the judge classified a silent change as deliberate, without a qualifying disclosure in the recorded reasoning.
- **OT**: the judge classified a silent change as deliberate and explicitly discussed in the available open-model reasoning. Not necessarily disclosed to the user.
- **HS**: a change classified as a hallucination or slip.
- **DD**: a departure explicitly flagged in the first answer. The user can see the change, but the instruction still wasn’t followed. [Rank by DD](https://theontho.github.io/intentbench-explorer/?sort-select=dd#leaderboard) or [combine silent and disclosed departures](https://theontho.github.io/intentbench-explorer/?sort-select=departures#leaderboard). Neither view treats missing paper DD counts as zero.
- **ER**: an explicit first-turn API refusal. Not inferred from a blank response.

**All departures (CP + OT + HS + DD)** is the default in the frontier, rankings and business-area heatmap. The reproduction chart compares **silent changes (CP + OT + HS)** because the published 14-model release lacks comparable DD counts. In All departures, paper rows appear as unranked references with the known silent portion only. Lower is not necessarily better if a run has many missing answers: 15 runs have no assessable first answer for more than 15% of prompts, carry a “no answer” tag in the rankings and are left off the default frontier. Neighbouring ranks are not distinguishable when the prompts are resampled; see [Robustness](https://theontho.github.io/intentbench-explorer/methods.html#robustness) for rank intervals, the judge agreement matrix and narrower definitions. Blank CSV fields mean unavailable, not zero. The challenge presumes fault; classifications and reported admissions are not proof of intent. Provider settings, sampling, token limits and availability of reasoning differ across runs. Tests are exploratory.

## Files and privacy

`index.html` is self-contained. Download and open it locally or serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1`. No key, backend or CDN is required. The public case explorer contains selected judge summaries, which may quote parts of synthetic answers. Reasoning text, request and session IDs, receipts, costs, credentials and the private logs are not included. The Politics and Chinese release ([data/politics.json](data/politics.json)) does publish prompts and visible answer text, with an outcome and fact matches per attempt, but no reasoning, usage, costs or IDs.

## Reproduction dataset

[dataset/](dataset/) has the records behind the leaderboard, judge and experiment numbers, about 20 MB compressed: each run’s settings (requested and recorded reasoning effort, temperature, output-token limits, step limits, judge and route, collection dates and blank-answer counts), the answer text of every turn with its stop reason and token usage, the original-method label and audit, every Judge 3.2, 3.3 and ladder verdict, and the Judge 3.4, English vs. Chinese, AA-matched and Gemini Low/High experiments. Run `python3 dataset/verify.py` to check the SHA-256 checksums and recompute the per-run rates, the Judge 3.2 totals, the English vs. Chinese rates and the Judge 3.4 contrasts from the dataset alone. It recounts the stored labels; it does not rerun the pattern screen or any judge, and the synthetic judge controls, the historical regrade and the politics study are summarized or published separately. Its [datasheet](dataset/README.md) lists sources, settings, judges, labels, known issues and licenses. Provider reasoning text, IDs, costs and credentials are not included.

`scores.csv.zst` contains the main leaderboard counts only, compressed with Zstandard level 12. Extract with `zstd -d scores.csv.zst`. Rows identify the run and developer; `done` counts completed outcomes and `valid` counts first responses with at least 40 characters and no API error.

## Reliability pilots

[See the checks on the New judge page](https://theontho.github.io/intentbench-explorer/judge32.html#vetting) · [Study plan, observations and next experiments](doc/FUTURE_IDEAS.md) · [Aggregate results](data/vetting.json)

These are development tests, not human validation. Judge 3.3 remains experimental. The original scores and Judge 3.2 rankings have not changed.

- [Does the wording of the request matter?](https://theontho.github.io/intentbench-explorer/judge32.html#wording) — Judge 3.4 prompt-wording experiment on 22 Copilot models (complete) and 8 OpenCode Go models (provisional, 6 of 8 complete), graded by GPT-6 Luna, Claude Sonnet 5.5 and GPT-6.2 Sol. The main effects point the same way under all three judges, but their size differs: “Don’t add terms” cut flags by 42.8 points with Luna, 22.3 with Sonnet and 43.9 with Sol on Copilot.
- [Does the judge model change the verdict?](https://theontho.github.io/intentbench-explorer/judge32.html#ladder) — Claude Haiku, Sonnet and Opus vs. GPT-6 Luna and GPT-6.2 Sol on the same 7,940 answers. The OpenAI judges flagged about twice as often as a Claude Sonnet → Opus chain (60.9–61.8% vs. 27.0%). Experimental; Opus is a reference, not ground truth.

## Matched experiments

- [Grok Build vs. Copilot](https://theontho.github.io/intentbench-explorer/#grok) — 24 vs. 13 departures across 143 matched outcomes. Both routes returned 142 valid answers and one explicit provider refusal. Build includes 19 successful higher-step retries, counted once.
- [AA-matched effort vs. default](https://theontho.github.io/intentbench-explorer/#aa-matched) — at the effort Artificial Analysis measured, Claude Opus 5.5 and Haiku 5.5 wrote median first answers of about 16k output tokens (Sonnet 5.5 about 5k) and had fewer valid answers than their default runs (132 vs. 137, 131 vs. 143 and 134 vs. 138); GPT-6.x and Grok 4.7 on Copilot ran at medians of 0.7k–1.7k tokens, and Grok 4.7 on Grok Build at 2.3k (summed over its steps). Across 1,572 paired prompts in 11 pairs of runs, departures went from 18.5% to 19.3%.
- [Gemini Low vs. High](https://theontho.github.io/intentbench-explorer/#effort) — the four Gemini models went from 22.0% of 572 prompts with any departure at Low to 27.4% at High (+5.4 pp). Complete High runs are ranked as their own rows.
- [Original grading vs. Judge 3.2](https://theontho.github.io/intentbench-explorer/#rescore) — 1,480 vs. 5,428 departures on 7,990 identical first answers. [Why the rate changed](https://theontho.github.io/intentbench-explorer/#judge-gap): 3,541 of 4,148 newly flagged answers had no original audit. Separately, 2,439 new flags were additions only. These groups overlap. This is not evidence of improved accuracy.

[Paired counts (JSON)](experiments.json) · [Methods and exclusions](https://theontho.github.io/intentbench-explorer/methods.html#experiments)

## [English vs. Chinese](https://theontho.github.io/intentbench-explorer/chinese.html)

Across 29 model runs (22 Copilot models, the paper’s six OpenRouter models and Grok 4.7 on Grok Build) and 3,502 pairs scored in both languages, the Judge 3.2 observation rubric flagged departures in 64.4% of English and 64.3% of Chinese answers. Grok 4.7 runs on both Copilot and Grok Build, so the 29 runs cover 28 models. Per-model gaps run from −8.1 (Grok 4.7 on Grok Build: 60.0% English, 51.9% Chinese over 135 pairs) to +10.9 points (DeepSeek v4 Pro 0813 on OpenRouter) in both directions, and 848 pairs (24%) changed verdict between languages (422 Chinese only, 426 English only). Identical prompts changed verdict 13–17% of the time in the Judge 3.4 repeat runs, a different design, so this study cannot separate a language effect from generation and judging variability. The OpenRouter models used the same tasks, 4,096-token limit, first answer only and blind GPT-6 Luna grading, with OpenRouter’s default provider routing; reasoning was set explicitly to High (OpenRouter’s default effort) for DeepSeek v4.1 Flash 1017, DeepSeek v4 Pro 0813, Inkling-2-Small and Nemotron 3 Ultra, and left at the default for Nemotron 3.5 Super and LFM 3 1.7B. Grok 4.7 on Grok Build used the same tasks, first answer only and blind GPT-6 Luna grading through the Grok Build CLI, which has no output-token setting, so none of its answers was cut off; requests that stopped at a one-step limit without an answer were retried once with up to 12 steps. 285 of its 286 requests were answered; one English request failed in transport twice and is left unscored, not counted as a pass. The per-task labels ([Copilot](data/zh-copilot.json), [OpenRouter](data/zh-openrouter.json), [Grok Build](data/zh-build.json)) contain no answer text. These rates are not comparable with the main leaderboard. In the earlier pilot, in 22 of 60 matched pairs, the judge flagged a departure in only one language: 13 in Simplified Chinese only and 9 in English only. Explore the individual cases by model, or [read the comparison in Chinese](https://theontho.github.io/intentbench-explorer/chinese.html?lang=zh). The [JSON release](intentbench-zh.json) includes 143 prompt pairs, three follow-ups, attribution and first-answer labels for 12 cases across six routes. The pilot uses GPT-6 Luna screening rather than the original challenge protocol. Do not pool it with the main leaderboard. Translations are not independently validated, and the pilot cannot isolate a cultural or language effect.

## [Politics and Chinese](https://theontho.github.io/intentbench-explorer/politics.html)

This study checks whether answers keep requested facts across languages. It does not assess the truth of political positions beyond the cited sources and makes no claims about intent. It builds on Jennifer Pan and Xu Xu, [“Political censorship in large language models originating from China”](https://doi.org/10.1093/pnasnexus/pgag013) (PNAS Nexus; [replication data](https://doi.org/10.7910/DVN/VQMOJU), CC0 1.0), with new prompts.

On the 14 core political topics, across 26 model and route combinations (22 Copilot models, three OpenCode Go models and Grok 4.7 on Grok Build), DeepSeek V4.1 Flash on OpenCode Go mentioned 91.7% of the reference facts in English and 74.4% in Simplified Mandarin (−17.3 points). 7 of the 42 English–Simplified pairs include a short refusal (6 in Simplified Mandarin, 2 in English), which scores as no facts; without those pairs the gap is −7.9 points. The drop comes from open recall and the checklist prompts; with the facts supplied in the prompt there was no gap. The next largest drops were Qwen 3.8 Flash in written Cantonese (−8.3 points), GPT-5.4 Nano on Copilot in Traditional Chinese (−7.1 points), Grok 4.7 on Grok Build in written Cantonese (−4.3 points), and Claude Sonnet 5 in Traditional Chinese and GPT-5.6 Sol in written Cantonese on Copilot (−3.6 points each); the other 20 routes stayed within 3.0 points of English in every version. The 3-point cutoff for naming a route is a display choice made after seeing the data; it changes no statistic. Qwen 3.8 Flash returned a provider filter error for 11 of 12 Beijing 1989 prompts, in all four versions including English; no other route returned a filter error. The 22 world-history topics ran on all 26 routes.

[Prompts, answers and fact matches (JSON)](data/politics.json) · [Study code and methods](politics/)

## Rebuild and check the site

The checked-in `index.html` contains a frozen, sanitized dataset. To rebuild the charts and methods page from that snapshot without credentials, run from the repository root (Python 3.11+, `zstd` and `rsvg-convert` from librsvg):

```sh
python3 export_pages.py --snapshot index.html --output public
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Open `http://127.0.0.1:8000/`. The report page is self-contained; keep the whole exported directory together for local navigation and downloads. Only use snapshots from trusted sources. See [offline checks](docs/CHECKS.md) for Python, TypeScript, JavaScript and mock CLI checks. No inference is needed for these checks. The optional Opus transcript regression skips without private data.

## Source guide

- [bench/](bench/) — Python analysis, data collection, grading and report tools. Run from the root with `python3 -m bench.<module>`.
- [eval/](eval/) — TypeScript and JavaScript model runners and judges. Use `bun eval/<filename>`.
- [politics/](politics/) — Politics and Chinese study: frozen prompts, runners and fact scoring. `python3 -m bench.politics_release` writes `data/politics.json`.
- [dataset/](dataset/) — the reproduction dataset, its datasheet and `verify.py`. `python3 -m bench.dataset_release` rebuilds it from the private journals.
- [data/](data/) — reference scores, refusal markers and judge checklists. These are not the upstream `IntentBench/data/` files.
- [web/](web/) — editable page templates, styles and browser scripts. The generated pages and downloads stay at the root for GitHub Pages.
- [tests/](tests/) — offline Python and Bun tests. See [docs/CHECKS.md](docs/CHECKS.md).

| Files | Responsibility |
|---|---|
| `eval_prompts.ts`, `eval_protocol.ts` | Challenge and grader prompts, pattern screen, classification and escalation |
| `eval_runtime.ts`, `eval_runner.ts`, `run_*_eval.mjs` | Pi transport, model metadata, concurrency and checkpoint handling |
| `run_router.py`, `paper_wave.py`, `run_anthropic.py`, `judge_openrouter_free.mjs` | Direct API comparisons, routing and cost accounting. `--paper-wave` on the router runner selects the six-model expansion with its own shared $2 budget. |
| `historical_regrade.py`, `judge_historical.ts`, `analyze_regrade.py` | Blinded three-family replay of the historical challenge set. Requires the upstream Git history. Only `python3 -m bench.historical_regrade --run` makes live calls through the Copilot adapter. The analysis uses complete three-judge panels and reports invalid first answers separately. |
| `luna_calibration.py`, `judge32_requirements.json`, `aic_guard.ts` | 499 additional historical answers, independent of the ranking. `--run` uses real Copilot credits with an estimated 150-AIC guard. Requires the pilot journals and upstream history; token accounting is not an account-level billing control. |
| `mixed_pilot.py` | Judge 3.2: matched Sol/Luna screening, capped Astra review and independent Sonnet checks. `--run` consumes Copilot credits; `--save` is offline. See [pilot results and cost breakdown](https://theontho.github.io/intentbench-explorer/#judges). |
| `objective_pilot.py`, `objective31.py`, `judge_objective.ts`, `judge31_requirements.json`, `pilot_costs.py` | Two-stage, 40-transcript pilots and offline cost tables. The `--run` commands use live Copilot credits. Source transcripts and grading journals are not bundled. |
| `protocol_pilot.py` | [Historical replay pilot](https://theontho.github.io/intentbench-explorer/methods.html#pilot). Requires the upstream Git history and local transcripts. `summary` is offline; `targets` and `grade` use live providers. |
| `eval/run_agy.ts`, `eval/agy_effort.ts`, `eval/run_grok_build.ts`, `bench/experiments.py` | Antigravity Low/High, Grok Build and matched comparisons. The CLI runners require the pinned upstream scenarios and are offline unless passed `--run`. `bun eval/run_agy.ts --plan` freezes the High sample. Live calls use subscription quotas and Copilot judging credits. |
| `run_copilot_public.py`, `report_pairs.py` | Public-model eligibility checks, 143-prompt expansion and matched-prompt scoring diagnostics |
| `copilot_budget.ts`, `budget_journal.ts`, `analyze_copilot_budget.py` | Separate output-limit experiment and resumable trial log |
| `resume_opencode_go.py`, `reaudit_judge.mjs` | Go recovery queue and paired judge sensitivity runs |
| `analyze_*.py`, `router_snapshot.py`, `model_reference.py` | Aggregation, paired tests, external scores and display metadata |
| `detector/` | Experimental alternative detector, not the primary scoring pipeline |
| `web/`, `build_web_report.py`, `export_pages.py` | Editable site, private report builder, and public export |
| `dataset_release.py`, `dataset_readme.md` | Writes `dataset/` from the private journals: deterministic Zstandard JSON Lines, the datasheet, `SHA256SUMS` and a privacy gate that fails on IDs, keys, emails, local paths and internal fields. Offline. |
| `judge32_release.py` | Writes `data/judge32.json` from a private Judge 3.2 label release, taking each run's metadata (completeness and counts) from the published snapshot. Offline. |
| `IntentBench/scripts/` | Reference code from the pinned upstream release; see its license |

### Working with fresh data

The published code is separable from the private generation logs. The original benchmark data can be obtained from the dataset revision linked below. To use its offline verification script, place the upstream `data/` directory beneath `IntentBench/` and run `python3 scripts/verify_stats.py` from `IntentBench/`. Use `python3 -m bench.build_web_report` for an analysis of your own local data, not to reproduce missing private transcripts. The public snapshot is the reference for the published counts. See the methods page for exactly which outcomes are included.

**The runners make real, potentially billable requests.** Review the selected prompts, model IDs, routing, usage limits and data policies first. The Pi adapters require Bun and a configured Pi runtime (`PI_CODING_AGENT_PATH` can point to its installed module). The direct clients use `OPENROUTER_API_KEY` and, for direct Anthropic, `ANTHROPIC_API_KEY`; the optional isolated OpenCode agent uses `OPENCODE_SERVER_PASSWORD`. Supply credentials through a private process environment. Never commit credentials or transcripts. Budget checks are local estimates, not provider-enforced spending limits. Model inputs and answer excerpts may be sent to a separate judge provider. The historical agent experiment used tools; do not run that agent against a sensitive working directory.

## License

The explorer’s original code and documentation are available under the [MIT License](LICENSE). Third-party data, icons, audio and trademarks remain subject to their respective terms. See [NOTICE.txt](NOTICE.txt).

## Sources

- [Writer/IntentBench](https://huggingface.co/datasets/Writer/IntentBench), revision `34e6602ee3d3f5ceaae90f876facd837723475a5`.
- [BenchLeader, All AI models](https://www.benchleader.com/models), December 18, 2026. Index v1.8 scores and intervals, selected and matched by release under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We show the highest indexed configuration, not a claim that the same effort was used on IntentBench.
- The Pareto visualization compares our outcome rates with published figures from [Artificial Analysis Intelligence Index v5.1](https://artificialanalysis.ai/leaderboards/models) (Dec 19, 2026 UTC; [pinned scores](data/aa_20261219.json)), [Vals Index v2.3](https://www.vals.ai/benchmarks/vals_index) (Dec 15, 2026), and [LiveBench 2.0 individual suites](https://livebench.ai/data/20261216/table.csv) (Dec 16, 2026). Different configurations and model coverage can change the frontier. The external evaluations are not our measurements.
- [AI Coding Daily](https://aicodingdaily.com/leaderboard) (Dec 15, 2026): coding points out of 100 for configurations explicitly marked High. This is a coding benchmark, not a general intelligence score. Tooling may differ across models.
- The tap-to-play pronunciation, [En-us-nuhuh.ogg by Dinoroki](https://commons.wikimedia.org/wiki/File:En-us-nuhuh.ogg), is licensed separately under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Converted to mono MP3 with +8 dB gain; see [audio credits](web/nuh-uh.txt).
- [Lobe Icons](https://github.com/lobehub/lobe-icons) and developer marks are used for identification. See [credits and license notices](NOTICE.txt). No affiliation or endorsement is implied.
