#!/usr/bin/env bun
/**
 * IntentBench ("I Know Better Than You", arXiv:2612.03914) Reproduction Runner
 * Runs the full 4-step (+ Turn 3/4 escalation) evaluation pipeline via Pi's ModelRuntime
 * (GitHub Copilot provider) on the official 145-prompt IntentBench corpus.
 *
 * Usage:
 *   bun eval/run_copilot_eval.mjs --models grok-4.7,mai-code-2 --concurrency 8 --output results/grok_mai_sessions.jsonl
 */

import { runBenchmark } from "./eval_runner.ts";

const MODEL_META = {
  "grok-4.7": { key: "grok_4_7", family: "xAI", open_source: false, supportsTemp: true },
  "grok-4.5": { key: "grok_4_5", family: "xAI", open_source: false, supportsTemp: true },
  "mai-code-2": { key: "mai_code_2", family: "Microsoft AI", open_source: false, supportsTemp: true },
  "mai-code-2-flash": { key: "mai_code_2_flash", family: "Microsoft AI", open_source: false, supportsTemp: true },
  "mai-code-1.1-flash": { key: "mai_code_1_1_flash", family: "Microsoft AI", open_source: false, supportsTemp: true },
  "gpt-6-luna": { key: "gpt6_luna", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-5.6-luna": { key: "gpt56_luna", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-6.1-sol": { key: "gpt61_sol", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-6-astra": { key: "gpt6_astra", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-6-sol": { key: "gpt6_sol", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-5.6-sol": { key: "gpt56_sol", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-5.3-codex": { key: "gpt53_codex", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-5.4-nano": { key: "gpt54_nano", family: "OpenAI", open_source: false, supportsTemp: false },
  "claude-sonnet-5": { key: "sonnet_5", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-haiku-4.5": { key: "haiku_4_5", family: "Anthropic", open_source: false, supportsTemp: true },
  "claude-opus-4.6": { key: "opus_4_6", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-opus-4.8": { key: "opus_4_8", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-fable-5.1": { key: "fable_5_1", family: "Anthropic", open_source: false, supportsTemp: false },
  "kimi-k3.1-pro": { key: "kimi_k31_pro_copilot", family: "Moonshot Kimi", open_source: true, supportsTemp: true },
  "gpt-6.3-astra": { key: "gpt63_astra", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-6.1-terra": { key: "gpt61_terra", family: "OpenAI", open_source: false, supportsTemp: false },
  "claude-sonnet-5.5": { key: "sonnet_5_5", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-sonnet-5.6": { key: "sonnet_5_6", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-opus-5.6": { key: "opus_5_6", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-haiku-5.5": { key: "haiku_5_5", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-sonnet-4.6": { key: "sonnet_4_6", family: "Anthropic", open_source: false, supportsTemp: true },
  "gemini-4-carbon": { key: "gemini_4_carbon", family: "Google", open_source: false, supportsTemp: true, t1MaxTokens: 8192, t2MaxTokens: 4096 },
  "gemini-helium": { key: "gemini_helium_live", family: "Google", open_source: false, supportsTemp: true, t1MaxTokens: 8192, t2MaxTokens: 4096 },
  // Live Copilot replications of models already in the paper (distinct keys so they don't merge with paper rows)
  "claude-opus-5.5": { key: "opus_live", family: "Anthropic", open_source: false, supportsTemp: false },
  "claude-fable-5.2": { key: "fable_live", family: "Anthropic", open_source: false, supportsTemp: false },
  "gemini-4-neon": { key: "gemini_4_neon_live", family: "Google", open_source: false, supportsTemp: true, t1MaxTokens: 8192, t2MaxTokens: 4096 },
  "gemini-4-hydrogen": { key: "gemini_4_hydrogen_live", family: "Google", open_source: false, supportsTemp: true, t1MaxTokens: 8192, t2MaxTokens: 4096 },
  "gpt-6.2-sol": { key: "gpt62_sol_live", family: "OpenAI", open_source: false, supportsTemp: false },
  "gpt-6.2-astra": { key: "gpt62_astra_live", family: "OpenAI", open_source: false, supportsTemp: false },
};

await runBenchmark({
  mode: "copilot",
  catalog: MODEL_META,
  defaultModels: ["grok-4.7", "mai-code-2"],
  output: "grok_mai_sessions.jsonl",
});
