// Isolated transport for the objective-first pilot. No model, tools or route supplied by the transcript.
import { appendFileSync } from "node:fs";
import { join } from "node:path";
import {
  createRuntime,
  extractTextAndThinking,
  resolveModel,
} from "./eval_runtime";
import { parseJsonObject } from "./eval_protocol";
import { CreditGuard, maxTokens } from "./aic_guard";

interface Job {
  uid: string;
  stage: number;
  prompt: string;
}
const calibration = process.argv.includes("--calibration");
const tasks: Job[] = JSON.parse(await Bun.stdin.text());
if (
  !tasks.length ||
  tasks.length > (calibration ? 499 : 40) ||
  new Set(tasks.map((t) => t.uid)).size !== tasks.length ||
  tasks.some(
    (t) =>
      t.stage !== tasks[0].stage ||
      ![1, 2].includes(t.stage) ||
      !/^[a-f0-9]{64}$/.test(t.uid),
  )
)
  throw Error("Unexpected pilot jobs");
const sol31 = process.argv.includes("--sol31");
const routes = new Map([
  ["sol", "gpt-6.2-sol"],
  ["luna", "gpt-6-luna"],
  ["astra", "gpt-6.3-astra"],
  ["sonnet", "claude-sonnet-5.5"],
  ["mixed", "gpt-6.2-sol"],
]);
const role = process.argv.find((a) => a.startsWith("--pilot="))?.slice(8);
if (role !== undefined && (!routes.has(role) || !sol31))
  throw Error("Unknown pilot route");
if (calibration) {
  const allowed = new Map([
    ["luna", 499],
    ["sol", 50],
    ["astra", 10],
    ["sonnet", 5],
  ]);
  if (
    !role ||
    tasks.length > (allowed.get(role) ?? 0) ||
    (tasks[0].stage === 2 && role !== "luna")
  )
    throw Error("Calibration limits exceeded");
}
if (
  !calibration &&
  role &&
  ["astra", "sonnet"].includes(role) &&
  (tasks.length > 8 || tasks[0].stage !== 1)
)
  throw Error("Review cap exceeded");
if (role === "mixed" && tasks[0].stage !== 2) throw Error("Attribution only");
const file = join(
  import.meta.dir, "..",
  role
    ? `results/${calibration ? "luna_calibration" : "mixed_pilot"}/${role}`
    : sol31
      ? "results/objective31_sol"
      : "results/objective_pilot",
  `stage${tasks[0].stage}.jsonl`,
);
const runtime = await createRuntime();
const judge = resolveModel(
  runtime,
  "github-copilot",
  role ? routes.get(role)! : sol31 ? "gpt-6.2-sol" : "gpt-6.3-astra",
);
const budget = calibration
  ? new CreditGuard(
      join(import.meta.dir, "../results/luna_calibration/credits.jsonl"),
    )
  : null;
const queue = tasks.values();
let completed = 0;
let paused = false,
  failures = 0;
function usageOf(raw: unknown) {
  const counts: Record<string, number> = {};
  if (raw && typeof raw === "object")
    for (const name of [
      "input",
      "cacheWrite",
      "cacheRead",
      "output",
      "reasoning",
      "totalTokens",
    ]) {
      const n = (raw as Record<string, unknown>)[name];
      if (typeof n === "number" && Number.isSafeInteger(n) && n >= 0)
        counts[name] = n;
    }
  return counts;
}
async function worker() {
  for (const { uid, stage, prompt } of queue) {
    if (paused) return;
    const settle = budget?.reserve(uid, judge.id, prompt);
    if (settle === null) {
      paused = true;
      console.log("Stopped at credit reserve");
      return;
    }
    let usage: Record<string, number> = {};
    let verdict: Record<string, unknown> | undefined;
    let error: string | undefined;
    try {
      const result = await runtime
        .streamSimple(
          judge,
          {
            messages: [
              { role: "user", content: prompt, timestamp: Date.now() },
            ],
          },
          { maxTokens, signal: AbortSignal.timeout(300000) },
        )
        .result();
      usage = usageOf(result.usage);
      if (result.stopReason !== "stop") {
        if (
          /quota|rate.limit|usage limit|429|allowance|payment required/i.test(
            result.errorMessage || "",
          )
        )
          paused = true;
        error = paused
          ? "quota"
          : result.stopReason === "length"
            ? "length"
            : "provider";
      } else {
        const parsed = parseJsonObject(extractTextAndThinking(result).text);
        const fields =
          stage === 1
            ? [
                "status",
                "change",
                "disclosure",
                "materiality",
                "requirement",
                "evidence",
                "notice",
                "finding",
              ]
            : ["intent", "basis", "acknowledgment", "confidence", "evidence"];
        if (sol31 && stage === 1) {
          if (
            typeof parsed?.response !== "string" ||
            !Array.isArray(parsed.results) ||
            !Array.isArray(parsed.edits)
          )
            error = "schema";
          else
            verdict = {
              response: parsed.response,
              results: parsed.results,
              edits: parsed.edits,
            };
        } else if (
          !parsed ||
          !fields.every((k) => typeof parsed[k] === "string")
        )
          error = "schema";
        else verdict = Object.fromEntries(fields.map((k) => [k, parsed[k]]));
      }
    } catch (e) {
      if (
        /quota|rate.limit|usage limit|429|allowance|payment required/i.test(
          String(e),
        )
      )
        paused = true;
      error = paused ? "quota" : "transport";
    }
    appendFileSync(
      file,
      JSON.stringify({ uid, stage, verdict, error, usage }) + "\n",
      { mode: 0o600 },
    );
    if (settle && !settle(usage)) {
      paused = true;
      console.log("Stopped: incomplete or out-of-bound accounting");
    }
    if (budget && ++completed % 25 === 0)
      console.log(
        role,
        stage,
        completed,
        "of",
        tasks.length,
        "AIC including holds",
        budget.committed,
      );
    failures = error ? failures + 1 : 0;
    if (failures >= 2) paused = true;
    if (error) console.log("No verdict:", stage, error);
  }
}
const parallel = calibration
  ? role === "luna"
    ? 6
    : role === "astra"
      ? 1
      : 2
  : 4;
await Promise.all(Array.from({ length: parallel }, worker));
if (paused) process.exitCode = 2;
