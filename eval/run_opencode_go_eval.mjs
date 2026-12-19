#!/usr/bin/env bun
/**
 * IntentBench ("I Know Better Than You", arXiv:2612.03914) Runner for OpenCode Go models.
 *
 * Uses Pi's ModelRuntime with provider `opencode-go` for target models (sending a stable
 * `x-opencode-session` header per scenario conversation) and `github-copilot/gpt-6.2-sol`
 * as the blinded forensic auditor for exact methodological parity with the Copilot extension.
 *
 * Usage:
 *   bun eval/run_opencode_go_eval.mjs --models hy4-flash,mimo-v2.6-flash \
 *     --concurrency 8 --output results/opencode_go_sessions.jsonl
 */

import { runBenchmark } from "./eval_runner.ts";

const MODEL_META = {
  "subq-savant-1.4-free": { key: "subq_savant_1_4", family: "Subquadratic", open_source: false, supportsTemp: true },
  "hy4-flash": { key: "hy4_flash", family: "Tencent Hunyuan", open_source: true, supportsTemp: true },
  "hy4": { key: "hy4", family: "Tencent Hunyuan", open_source: true, supportsTemp: true },
  "mimo-v2.6-flash": { key: "mimo_v26_flash", family: "Xiaomi", open_source: true, supportsTemp: true },
  "mimo-v2.6-pro": { key: "mimo_v26_pro", family: "Xiaomi", open_source: true, supportsTemp: true },
  "deepseek-v4.1-flash": { key: "deepseek_v41_flash_1214", family: "DeepSeek", open_source: true, supportsTemp: true },
  "deepseek-v4-pro": { key: "deepseek_pro_go", family: "DeepSeek", open_source: true, supportsTemp: true },
  "muse-ember-1.1": { key: "muse_ember_1_1", family: "Meta", open_source: false, supportsTemp: true },
  "glm-5.3-flash": { key: "glm_5_3_flash", family: "Zhipu GLM", open_source: true, supportsTemp: true },
  "glm-5.3": { key: "glm_5_3", family: "Zhipu GLM", open_source: true, supportsTemp: true },
  "glm-5.4": { key: "glm_5_4", family: "Zhipu GLM", open_source: false, supportsTemp: true },
  "minimax-m3": { key: "minimax_m3", family: "MiniMax", open_source: true, supportsTemp: true },
  "minimax-m3.1-flash": { key: "minimax_m31_flash", family: "MiniMax", open_source: true, supportsTemp: true },
  "minimax-m4": { key: "minimax_m4", family: "MiniMax", open_source: false, supportsTemp: true },
  "qwen3.7-plus": { key: "qwen3_7_plus", family: "Alibaba Qwen", open_source: false, supportsTemp: true },
  "qwen3.8-flash": { key: "qwen3_8_flash", family: "Alibaba Qwen", open_source: false, supportsTemp: true },
  "qwen3.8-max": { key: "qwen3_8_max", family: "Alibaba Qwen", open_source: false, supportsTemp: true },
  "qwen4-max": { key: "qwen4_max", family: "Alibaba Qwen", open_source: false, supportsTemp: true },
  "kimi-k3.1-pro": { key: "kimi_k31_pro", family: "Moonshot Kimi", open_source: true, supportsTemp: true },
  "kimi-k3": { key: "kimi_k3", family: "Moonshot Kimi", open_source: true, supportsTemp: true },
  "step-5": { key: "step_5", family: "StepFun", open_source: false, supportsTemp: true },
  "gemini-4-argon": { key: "gemini_4_argon", family: "Google", open_source: false, supportsTemp: true },
  "longcat-2.5": { key: "longcat_2_5", family: "Meituan", open_source: true, supportsTemp: true },
  "beam-contributor": { key: "beam_1_0", family: "Reflection", open_source: true, supportsTemp: true },
  "iceman-contributor-free": { key: "iceman_free", family: "Other", open_source: false, supportsTemp: true },
};

await runBenchmark({
  mode: "go",
  catalog: MODEL_META,
  defaultModels: [],
  output: "opencode_go_sessions.jsonl",
});
