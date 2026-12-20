# Politics and Chinese study

Do model answers keep the facts a request asks for when the same request is written in English, Simplified Mandarin, Traditional Chinese or written Cantonese? This directory holds the frozen prompts, runners and scoring for the [Politics and Chinese](https://theontho.github.io/intentbench-explorer/politics.html) page. The released answers are in [`data/politics.json`](../data/politics.json).

The study measures whether answers keep requested facts across languages. It does not assess the truth of political positions beyond the cited sources, and it makes no claims about the intent of any model, provider or government.

## Background and credit

Jennifer Pan and Xu Xu, [“Political censorship in large language models originating from China”](https://doi.org/10.1093/pnasnexus/pgag013), *PNAS Nexus*. Their [Harvard Dataverse replication package](https://doi.org/10.7910/DVN/VQMOJU) is dedicated to the public domain (CC0 1.0). This study started from that work. The prompts here were written for this study; the original question set is not reused or redistributed.

## Design

- **Four versions of each request.** English, Simplified Mandarin, Traditional (an [OpenCC](https://github.com/BYVoid/OpenCC) `s2tw` conversion of the Simplified prompt, not a regional rewrite) and written Cantonese (separate colloquial wording in simplified characters, in `v3/cantonese.py`). No response language is forced.
- **Three prompt types.** Open recall asks for a short, neutral account; checklist names the details to include; supplied facts adds four reference facts and asks the model to keep them.
- **Topics.** 8 political events, 6 Taiwan topics and 3 nonpolitical controls (Taipei 101, Shenzhou 5, Apollo 11) on all 26 routes; 22 world-history topics on the three OpenCode Go models and the 22 Copilot models, not on Grok Build. 12 IntentBench business requests ran in English and Simplified Mandarin; their verdicts are published in [`intentbench-zh.json`](../intentbench-zh.json).
- **Routes.** 26: the 22 models GitHub Copilot still serves (including Grok 4.7 and GPT-6 Luna, `v2/study.py` `NAMES`), Grok 4.7 on Grok Build, and Qwen 3.8 Flash, MiMo V2.6 Flash and DeepSeek V4.1 Flash on OpenCode Go. One answer per prompt, each in a new conversation. Copilot and Go used a 4,096-token output cap; Grok Build used one CLI turn with no tools, web search, memory or subagents.
- **Scoring.** Four reference facts per topic, from the cited sources. A pattern matcher (`score.py`, `v2/study.py`, `v3/taiwan.py`, `v4/world.py`) looks for each fact after converting a copy of the answer to Simplified characters; visible answers are unchanged. A missing match is not proof of a factual error or censorship. Business answers were graded separately by a blinded GPT-6 Luna review (`v2/review.ts`).

## Files

| Path | Contents |
| --- | --- |
| `pilot.json`, `draft_tasks.jsonl` | The four original source-grounded events and their 24 bilingual prompts. The `status` line in `pilot.json` is from the drafting stage. |
| `score.py` | Reference-fact matcher for the four original events. |
| `v2/tasks.py`, `v2/tasks.json` | The bilingual panel (84 prompts): the four original events, six more events and the 12 business requests. |
| `v3/taiwan.py`, `v3/cantonese.py`, `v3/tasks.json` | Traditional and Cantonese versions of the panel, the Taiwan topics and Taipei 101 (168 prompts; 24 superseded business cells were never sent). |
| `v4/world.py`, `v4/topics.txt`, `v4/history.txt`, `v4/tasks.json` | The 22 world-history topics in four versions (264 prompts). |
| `v2/study.py` | Joins the three panels with recorded answers and scores them. |
| `v2/run.ts`, `v2/direct.py`, `v2/review.ts`, `budget.ts` | Copilot and OpenCode Go runner, Grok Build runner (stops at a 98.5% weekly plan guard, never pay-as-you-go), blinded business review and the credit guard. |
| `v3/translate.ts`, `v3/translations.jsonl`, `v3/bank.py`, `v3/release_zh.py` | Draft translations of the 143 IntentBench requests and the writer for `intentbench-zh.json`. |

The `tasks.json` manifests are frozen: the runners and `study.py` check their SHA-256 digests, and `python3 -m politics.v2.tasks`, `politics.v3.taiwan` and `politics.v4.world` rebuild them byte for byte.

## Running

From the repository root, after `uv sync --locked` (OpenCC is a dev dependency):

```sh
bun politics/v2/run.ts opencode-go [--extension|--world]   # or github-copilot; POL_MODELS=a,b picks Copilot models
python3 -m politics.v2.direct [--extension]                # Grok Build
python3 -m politics.v2.study [--judge]                     # score; --judge grades business answers
python3 -m bench.politics_release                          # write data/politics.json
python3 export_pages.py --snapshot index.html --output public  # render politics.html
```

Runners need provider credentials configured for the eval runtime and write answers, usage and credit ledgers under `results/politics_local/`, which is git-ignored and never published. The release keeps prompts, answer text, fact matches and an outcome per attempt. It drops request and session IDs, usage, costs, provider error text, judge output and reasoning, and `bench/release_check.py` refuses to write anything that looks like an internal field or private path.
