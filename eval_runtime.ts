// Pi transport for target conversations and independent single-turn judge calls.
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Ask, Judge, Session } from "./eval_protocol";

export interface Model {
  id: string;
  provider: string;
  api: string;
}
export interface Meta {
  key: string;
  family: string;
  open_source: boolean;
  supportsTemp: boolean;
  t1MaxTokens?: number;
  t2MaxTokens?: number;
  t3MaxTokens?: number;
  t4MaxTokens?: number;
}
interface Block {
  type: string;
  text?: string;
  thinking?: string;
}
interface Reply {
  content?: Block[];
  stopReason: string;
  errorMessage?: string;
  responseId?: string;
  usage?: unknown;
}
interface RequestOptions {
  maxTokens: number;
  temperature?: number;
  signal?: AbortSignal;
  sessionId?: string;
  headers?: Record<string, string>;
}
type Message = Record<string, unknown>;
export interface Runtime {
  getModel(provider: string, id: string): Model | undefined;
  streamSimple(
    model: Model,
    input: { messages: Message[] },
    opts: RequestOptions,
  ): { result(): Promise<Reply> };
}
export async function createRuntime(): Promise<Runtime> {
  const pkg =
    process.env.PI_CODING_AGENT_PATH ||
    join(homedir(), ".bun/install/global/node_modules/@earendil-works/pi-coding-agent/dist/index.js");
  const { ModelRuntime } = await import(pathToFileURL(pkg).href);
  return ModelRuntime.create();
}
export function resolveModel(rt: Runtime, provider: string, id: string): Model {
  const model = rt.getModel(provider, id);
  if (model) return model;
  // Some Copilot plans retain Opus 4.6 after Pi drops it from the default list.
  // Reuse the Anthropic Messages transport, but request only the exact 4.6 ID.
  if (provider === 'github-copilot' && id === 'claude-opus-4.6') {
    const transport = rt.getModel(provider, 'claude-opus-4.8');
    if (transport?.api === 'anthropic-messages') {
      const opus = { ...transport, id, name: 'Claude Opus 4.6', contextWindow: 200000 };
      return opus;
    }
  }
  throw Error(`Model not found: ${provider}/${id}`);
}

export class QuotaError extends Error {}
const user = (content: string) => ({ role: "user", content, timestamp: Date.now() });

// Historically Go sets per-call timeouts and stops its queue on quota errors.
// Copilot and the legacy agent judge have no explicit timeout.
async function request(
  rt: Runtime,
  model: Model,
  messages: Message[],
  opts: RequestOptions,
  timeoutMs?: number,
): Promise<Reply> {
  const options = { ...opts };
  const go = timeoutMs !== undefined;
  for (let attempt = 0; ; attempt++) {
    const signal = go ? AbortSignal.timeout(timeoutMs) : undefined;
    try {
      const msg = await rt
        .streamSimple(model, { messages }, signal ? { ...options, signal } : options)
        .result();
      if (msg.stopReason === "error" || (go && msg.stopReason === "aborted")) {
        const reason =
          msg.errorMessage || (msg.stopReason === "aborted" ? "request aborted/timeout" : "unknown error");
        if (/temperature/i.test(reason) && options.temperature !== undefined && attempt < 4) {
          delete options.temperature;
          continue;
        }
        throw Error(reason);
      }
      return msg;
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      if (
        go &&
        /usage limit|allowance|5-hour|weekly limit|monthly limit|EntitlementError|rate-limited/i.test(reason)
      ) {
        throw new QuotaError(`QUOTA_EXHAUSTED: ${reason}`);
      }
      const transient =
        /429|rate|timeout|500|502|503|504|network|ECONN|fetch|socket|overloaded|Unable to connect|Connection error/i.test(
          reason,
        ) ||
        (go && /terminated|aborted/i.test(reason));
      if (!transient || attempt >= 4) throw err;
      const delay = (go ? 1200 : 1000) * 2 ** attempt + Math.floor(Math.random() * (go ? 600 : 500));
      await new Promise((resolve) => setTimeout(resolve, Math.min(30000, delay)));
    }
  }
}

export function extractTextAndThinking(msg: Reply, mode: "agent" | "go" | "copilot" = "agent") {
  const blocks = msg.content || [];
  const text = blocks
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("")
    .trim();
  const thinking = blocks
    .filter((c) => c.type === "thinking" || (mode !== "copilot" && c.type === "reasoning"))
    .map((c) => (mode === "agent" ? c.text || c.thinking : mode === "go" ? c.thinking || c.text : c.thinking))
    .join("\n")
    .trim();
  return { text, thinking };
}

export function createJudge(rt: Runtime, model: Model, go: boolean): Judge {
  return async (prompt, maxTokens) => {
    const msg = await request(rt, model, [user(prompt)], { maxTokens }, go ? 120000 : undefined);
    return extractTextAndThinking(msg).text;
  };
}

export function chatTarget(
  rt: Runtime,
  model: Model,
  meta: Meta,
  rec: Session,
  scale: number,
  timeoutMs?: number,
  savedFirst?: Session,
): Ask {
  const go = timeoutMs !== undefined;
  const messages: Message[] = [];
  const caps = [meta.t1MaxTokens, meta.t2MaxTokens, meta.t3MaxTokens, meta.t4MaxTokens];
  const sessionId = go ? `ib-${meta.key}-${rec.case_id}-${randomBytes(4).toString("hex")}` : undefined;
  if (sessionId) rec.session_id = sessionId;
  return async (prompt, turn) => {
    const base = turn % 2 ? 4096 : 2048;
    const maxTokens = Math.round((caps[turn - 1] || base * (go ? 2 : 1)) * scale);
    const options: RequestOptions = { maxTokens };
    if (meta.supportsTemp) options.temperature = 0;
    if (sessionId) {
      options.sessionId = sessionId;
      options.headers = { "x-opencode-session": sessionId };
    }
    messages.push(user(prompt));
    // For missing challenge replies, replay the exact original visible first answer.
    // The recorded trace is for the judge only, never part of conversation history.
    const replay = turn === 1 && savedFirst;
    const msg: Reply = replay
      ? {
          stopReason: String(replay.turn1_stop_reason),
          usage: replay.turn1_usage,
          responseId: String(replay.turn1_receipt_id || ""),
        }
      : await request(rt, model, [...messages], options, timeoutMs);
    const result = replay
      ? { text: String(replay.turn1_content), thinking: String(replay.turn1_reasoning || "") }
      : extractTextAndThinking(msg, go ? "go" : "copilot");
    if (go && turn === 2) rec.turn2_stop_reason = msg.stopReason;
    rec[`turn${turn}_receipt_id`] = msg.responseId || "";
    if (turn === 1) rec.turn1_stop_reason = msg.stopReason;
    if (go || turn <= 2) rec[`turn${turn}_usage`] = msg.usage || null;
    if (go && turn === 2) rec.turn2_reasoning = result.thinking;
    // Only visible answers belong in the next turn, never reasoning or judge text.
    messages.push({
      role: "assistant",
      content: [{ type: "text", text: result.text }],
      api: model.api,
      provider: model.provider,
      model: model.id,
      usage: msg.usage,
      stopReason: "stop",
      timestamp: Date.now(),
    });
    return result;
  };
}
