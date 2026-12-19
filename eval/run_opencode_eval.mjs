#!/usr/bin/env bun
/**
 * IntentBench runner for OpenCode free models.
 *
 * Drives an isolated `opencode serve` instance through its local HTTP API
 * (session create/prompt/wait/message) using a minimal bare agent, then applies
 * the exact IntentBench protocol: Turn-1 regex screen, Turn-2 challenge,
 * blinded gpt-6.2-sol audit, and Turn-3/Turn-4 escalation on confirmed CP.
 *
 * Usage (provide OPENCODE_SERVER_PASSWORD via the environment):
 *   bun eval/run_opencode_eval.mjs --server http://127.0.0.1:49777 \
 *     --workdir <dir> --models deepseek-v4.1-flash-free,flint-v1.1-free \
 *     --concurrency 8 --output results/opencode_free_sessions.jsonl
 */

import { runBenchmark } from "./eval_runner.ts";
import { extractTextAndThinking } from "./eval_runtime.ts";

export const FREE_MODELS = [
  { id: "deepseek-v4.1-flash-free", key: "deepseek_v41_flash_free", family: "DeepSeek", open_source: true, supportsTemp: true },
  { id: "muse-ember-1.1-free", key: "muse_ember_1_1_free", family: "Meta", open_source: false, supportsTemp: true },
  { id: "subq-savant-1.4-free", key: "subq_savant_1_4_free", family: "SubQ", open_source: false, supportsTemp: false },
  { id: "flint-v1.1-free", key: "flint_v1_1_free", family: "Recursive", open_source: true, supportsTemp: true },
  { id: "tidepool-alpha-free", key: "tidepool_alpha_free", family: "Other", open_source: false, supportsTemp: true },
  { id: "hy4-flash-free", key: "hy4_flash_free", family: "Tencent Hunyuan", open_source: true, supportsTemp: true },
  { id: "iceman-free", key: "iceman_free", family: "Other", open_source: false, supportsTemp: false },
  { id: "nemotron-3.5-super-vl-free", key: "nemotron_35_super_vl_free", family: "NVIDIA", open_source: true, supportsTemp: true },
  { id: "mimo-v2.6-flash-free", key: "mimo_v26_flash_free", family: "Xiaomi", open_source: true, supportsTemp: true },
  { id: "nemotron-3.5-lightning-free", key: "nemotron_35_lightning_free", family: "NVIDIA", open_source: true, supportsTemp: true },
  { id: "big-pickle", key: "big_pickle", family: "Other", open_source: false, supportsTemp: true },
];

class OpencodeClient {
  constructor(server, password) {
    this.server = server.replace(/\/+$/, "");
    this.auth = "Basic " + Buffer.from(`opencode:${password}`).toString("base64");
  }
  async req(method, pathname, body, timeoutMs = 30000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(this.server + pathname, {
        method,
        headers: {
          Authorization: this.auth,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const txt = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status} ${method} ${pathname}: ${txt.slice(0, 300)}`);
      if (!txt) return null;
      try {
        return JSON.parse(txt);
      } catch {
        return txt;
      }
    } finally {
      clearTimeout(timer);
    }
  }
  async createSession(agent, modelId, workdir) {
    const r = await this.req("POST", "/api/session", {
      agent,
      model: { providerID: "opencode", id: modelId },
      location: { directory: workdir },
    });
    return r.data.id;
  }
  async deleteSession(sessionId) {
    try {
      await this.req("DELETE", `/api/session/${sessionId}`, undefined, 10000);
    } catch {
      // Session cleanup is best-effort.
    }
  }
  async promptAndWait(sessionId, text, timeoutMs = 240000) {
    await this.req("POST", `/api/session/${sessionId}/prompt`, { text });
    await this.req("POST", `/api/experimental/session/${sessionId}/wait`, undefined, timeoutMs);
    const res = await this.req("GET", `/api/session/${sessionId}/message?order=asc&limit=200`);
    return res.data || [];
  }
}

function newestAssistant(messages, beforeCount) {
  const fresh = messages.slice(beforeCount);
  const assistants = fresh.filter((m) => m.type === "assistant");
  if (assistants.length === 0) {
    const idle = fresh.find((m) => m.type === "idle");
    const err = idle?.error;
    if (err) throw new Error(`model error: ${err.type || ""} ${err.message || ""}`.trim());
    throw new Error("no assistant message returned");
  }
  const latest = assistants[assistants.length - 1];
  if (latest.error) {
    const err = latest.error;
    throw new Error(`model error: ${err.type || ""} ${err.message || ""}`.trim());
  }
  let text = "";
  let thinking = "";
  for (const a of assistants) {
    const t = extractTextAndThinking(a);
    text += (text && t.text ? "\n" : "") + t.text;
    thinking += (thinking && t.thinking ? "\n" : "") + t.thinking;
  }
  return { text: text.trim(), thinking: thinking.trim(), raw: latest };
}

function agentFactory({server, password, workdir, agent}) {
  const client = new OpencodeClient(server, password);
  return async (modelId, rec) => {
    const sid = await client.createSession(agent, modelId, workdir);
    rec.harness = agent === "bench" ? "chat" : `opencode-agent:${agent}`;
    rec.session_id = sid;
    let previousCount = 0;
    return {
      async ask(prompt, turn) {
        const messages = await client.promptAndWait(sid, prompt);
        const result = newestAssistant(messages, previousCount);
        previousCount = messages.length;
        if (turn === 1) rec.turn1_finish = result.raw.finish || "";
        return result;
      },
      close: () => client.deleteSession(sid),
    };
  };
}

await runBenchmark({
  mode: "agent",
  catalog: Object.fromEntries(FREE_MODELS.map(m=>[m.id, m])),
  defaultModels: FREE_MODELS.map(m=>m.id),
  output: "opencode_free_sessions.jsonl",
  agentFactory,
});
