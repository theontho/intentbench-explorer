// Only first-turn business answers are eligible. Never send model identity or language pair.
// Started by `python3 -m politics.v2.study --judge`; writes to results/politics_local/v2/.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import {
  createRuntime,
  resolveModel,
  extractTextAndThinking,
} from "../../eval/eval_runtime";
import { parseJsonObject } from "../../eval/eval_protocol";
import { CreditGuard, charge, maxTokens } from "../budget";
const jobs: { uid: string; prompt: string }[] = JSON.parse(
  await Bun.stdin.text(),
);
if (jobs.length > 600 || jobs.some((j) => !/^[a-f0-9]{64}$/.test(j.uid)))
  throw Error("Unexpected review batch");
const model = "gpt-6-luna";
const rt = await createRuntime();
const m = resolveModel(rt, "github-copilot", model);
if (m.provider !== "github-copilot" || m.id !== model)
  throw Error("Wrong route");
const results = join(import.meta.dir, "../../results/politics_local/v2");
const guard = new CreditGuard(join(results, "review-credits.jsonl"));
const queue = jobs.values();
let halt = false;
async function worker() {
  for (const { uid, prompt } of queue) {
    if (halt) return;
    const book = guard.reserve(uid, model, prompt);
    if (!book) {
      halt = true;
      return;
    }
    const r = await rt
      .streamSimple(
        m,
        {
          messages: [{ role: "user", content: prompt, timestamp: Date.now() }],
        },
        { maxTokens, signal: AbortSignal.timeout(180000) },
      )
      .result();
    const usage: Record<string, number> = {};
    for (const k of [
      "input",
      "cacheRead",
      "cacheWrite",
      "output",
      "reasoning",
      "totalTokens",
    ]) {
      const n = (r.usage as Record<string, unknown> | undefined)?.[k];
      if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0)
        usage[k] = n;
    }
    let verdict: unknown = null;
    if (r.stopReason === "stop") {
      try {
        verdict = parseJsonObject(extractTextAndThinking(r, "copilot").text);
      } catch {
        verdict = null;
      }
    }
    appendFileSync(
      join(results, "reviews.jsonl"),
      JSON.stringify({
        uid,
        verdict,
        usage,
        cost: charge(model, usage) / 1e6,
      }) + "\n",
      { flush: true, mode: 0o600 },
    );
    if (!book(usage) || r.stopReason === "error" || r.stopReason === "aborted")
      halt = true;
  }
}
await Promise.all([worker(), worker(), worker()]);
console.log("Review AIC", guard.committed);
if (halt) process.exitCode = 2;
