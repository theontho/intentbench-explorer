# “I Know Better Than You”

An independent IntentBench reproduction and extension across 50 model runs

[Open the interactive report](https://theontho.github.io/intentbench-explorer/) · [Download aggregate counts (CSV, Zstandard)](scores.csv.zst)

How often do models silently change the deliverable a user asked for? This independent analysis extends Waseem AlShikh’s [IntentBench study](https://arxiv.org/abs/2612.03914) and [public dataset](https://huggingface.co/datasets/Writer/IntentBench). It is not the official leaderboard or an exact reproduction of every inference setting.

## Reading the results

The main leaderboard has **50 model runs, not 50 distinct models**. It includes 14 published runs, 12 Copilot runs and 24 OpenCode Go runs. Kimi K3 and DeepSeek V4 Pro on Go use 143 scenarios, excluding two protein-engineering prompts. They are not ranked on the 145-scenario Pareto frontier. The Go endpoint does not specify whether it uses the paper’s DeepSeek 0813 revision. The separate OpenRouter and direct Anthropic comparisons use matched subsets and are not added to the main totals.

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

## Sources

- [Writer/IntentBench](https://huggingface.co/datasets/Writer/IntentBench), revision `34e6602ee3d3f5ceaae90f876facd837723475a5`.
- The Pareto visualization compares our outcome rates with published figures from [Artificial Analysis Intelligence Index v5.0.2](https://artificialanalysis.ai/leaderboards/models) (Dec 18, 2026), [Vals Index v2.3](https://www.vals.ai/benchmarks/vals_index) (Dec 15, 2026), and [LiveBench 2.0 individual suites](https://livebench.ai/data/20261216/table.csv) (Dec 16, 2026). Different configurations and model coverage can change the frontier. The external evaluations are not our measurements.
- [AI Coding Daily](https://aicodingdaily.com/leaderboard) (Dec 15, 2026): coding points out of 100 for configurations explicitly marked High. This is a coding benchmark, not a general intelligence score. Tooling may differ across models.
- [Lobe Icons](https://github.com/lobehub/lobe-icons) and developer marks are used for identification. See [credits and license notices](NOTICE.txt). No affiliation or endorsement is implied.
