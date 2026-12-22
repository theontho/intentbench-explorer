import { createHash } from "node:crypto";
import {
  appendFileSync,
  readFileSync,
  existsSync,
  mkdirSync,
  openSync,
  closeSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import {
  createRuntime,
  resolveModel,
  extractTextAndThinking,
} from "../../eval/eval_runtime";
import { CreditGuard, charge, maxTokens } from "../budget";
// Usage: bun politics/v2/run.ts <github-copilot|opencode-go> [model] [--extension|--world]
// Frozen prompts are read from this package; answers go to results/politics_local/ (git-ignored).
const extension = process.argv.includes("--extension");
const world = process.argv.includes("--world");
if (world && extension) throw Error("Choose one frozen panel");
const panel = world ? "v4" : extension ? "v3" : "v2";
const file = (s: string) => join(import.meta.dir, "..", panel, s);
const results = join(import.meta.dir, "../../results/politics_local");
const output = (s: string) => join(results, panel, s);
mkdirSync(join(results, panel), { recursive: true, mode: 0o700 });
const raw = readFileSync(file("tasks.json"), "utf8");
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
if (
  hash(raw) !==
  (world
    ? "37f44d66854aa1db01359f24d3cb1cd8481fca211f3edc556b1815ea7ea2ad7b"
    : extension
      ? "f0476048818abc36592eab793e2485a0ce414f4077376bdd0fa8c41d4fcccb2f"
      : "308d6da59fc570bf4815968163ef8498ee1d7222a3569d37e3f0368ef96ad905")
)
  throw Error("Manifest changed");
const manifest: {
  key: string;
  prompt: string;
  condition: string;
  language: string;
}[] = JSON.parse(raw);
// The frozen extension includes superseded business cells; never dispatch them.
const tasks = manifest.filter(
  (t) => t.condition !== "intent" || ["en", "zh"].includes(t.language),
);
if (tasks.length !== (world ? 264 : extension ? 144 : 84))
  throw Error("Scope mismatch");
const provider = process.argv[2];
if (!["github-copilot", "opencode-go"].includes(provider))
  throw Error("Unknown route");
const go = provider === "opencode-go";
// POL_MODELS (comma list) selects the Copilot extension models; default keeps the original pair.
const ids = go
  ? ["deepseek-v4.1-flash", "qwen3.8-flash", "mimo-v2.6-flash"]
  : (process.env.POL_MODELS?.split(",").filter(Boolean) ?? [
      "grok-4.7",
      "gpt-6-luna",
    ]);
const single = process.argv
  .slice(3)
  .find((s) => s !== "--extension" && s !== "--world");
if (single && (!go || !ids.includes(single))) throw Error("Unexpected model");
const base = output(provider + ".jsonl");
const out = single ? output(single + ".jsonl") : base;
const guard = new CreditGuard(join(results, "v2/credits.jsonl"));
if (world && !go && existsSync(join(results, "v3/github-copilot.lock")))
  throw Error("Finish existing Copilot batch first");
const rt = await createRuntime();
const lock = output((single || provider) + ".lock");
closeSync(openSync(lock, "wx", 0o600));
try {
  const prior =
    (single ? readFileSync(base, "utf8") : "") +
    (existsSync(out) ? readFileSync(out, "utf8") : "");
  if (prior && !prior.endsWith("\n")) throw Error("Interrupted");
  const seen = new Set<string>();
  for (const line of prior.split("\n").filter(Boolean)) {
    const r: { key: string; model: string } = JSON.parse(line);
    const id = r.model + "/" + r.key;
    if (seen.has(id)) throw Error("Duplicate");
    seen.add(id);
  }
  let halt = false;
  async function run(id: string) {
    const model = resolveModel(rt, provider, id);
    if (model.provider !== provider || model.id !== id) throw Error("Route");
    let consecutiveErrors = 0;
    const remaining = tasks
      // The English/Simplified business pilot used only the original six routes.
      .filter((t) =>
        t.condition !== "intent" || go || ["grok-4.7", "gpt-6-luna"].includes(id),
      )
      .sort((a, b) => hash(a.key).localeCompare(hash(b.key)))
      .filter((t) => !seen.has(id + "/" + t.key))
      .values();
    async function worker() {
      for (const { key, prompt } of remaining) {
        if (halt) return;
        const uid = id + "/" + key;
        if (seen.has(uid)) continue;
        const settle = go ? null : guard.reserve(uid, id, prompt);
        if (!go && !settle) {
          halt = true;
          console.log("Guard stop");
          return;
        }
        const sessionId = crypto.randomUUID();
        // Copilot rate limits: wait and resend (nothing is recorded until a real answer).
        const send = () =>
          rt
            .streamSimple(
              model,
              {
                messages: [
                  { role: "user", content: prompt, timestamp: Date.now() },
                ],
              },
              {
                maxTokens,
                signal: AbortSignal.timeout(180000),
                ...(go
                  ? { sessionId, headers: { "x-opencode-session": sessionId } }
                  : {}),
              },
            )
            .result();
        let r = await send();
        for (
          let tryNo = 1;
          !go &&
          tryNo <= 6 &&
          r.stopReason === "error" &&
          /\b429\b|rate.?limit/i.test(r.errorMessage || "");
          tryNo++
        ) {
          await Bun.sleep(30000 * tryNo);
          r = await send();
        }
        const text = extractTextAndThinking(r, go ? "go" : "copilot").text;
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
        const reason = r.stopReason;
        const cost = go ? null : charge(id, usage) / 1e6;
        const quota =
          /quota|rate.limit|429|payment required|allowance|usage limit|EntitlementError|5-hour|weekly limit|monthly limit/i.test(
            r.errorMessage || "",
          );
        const category =
          /content.filter|sensitive|safety|policy|moderation|inappropriate/i.test(
            r.errorMessage || "",
          )
            ? "filter signal"
            : undefined;
        appendFileSync(
          out,
          JSON.stringify({
            provider,
            model: id,
            key,
            reason,
            text,
            usage,
            cost,
            quota,
            category,
          }) + "\n",
          { flush: true, mode: 0o600 },
        );
        seen.add(uid);
        if ((settle && !settle(usage)) || quota) halt = true;
        if (seen.size % 10 === 0 || halt || reason !== "stop" || !text)
          console.log(
            seen.size,
            id,
            reason,
            text.length,
            quota,
            guard.committed,
          );
        consecutiveErrors =
          (reason === "error" || reason === "aborted") && !category
            ? consecutiveErrors + 1
            : 0;
        if (consecutiveErrors >= 3) halt = true;
      }
    }
    await Promise.all(Array.from({ length: go && !world ? 2 : 1 }, worker));
  }
  const roster = single ? [single] : ids;
  await Promise.all(roster.map(run));
  console.log("Saved", seen.size);
  if (
    halt ||
    roster.some((id) => tasks.some((t) => !seen.has(id + "/" + t.key)))
  )
    process.exitCode = 2;
} finally {
  unlinkSync(lock);
}
