// Original English IntentBench, subscription CLI route. Never save CLI envelopes or reasoning.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  evaluate,
  parseJsonObject,
  type Ask,
  type Judge,
  type Session,
  type Scenario,
} from "./eval_protocol";
import {
  createRuntime,
  resolveModel,
  extractTextAndThinking,
} from "./eval_runtime";
const root = join(import.meta.dir, "../results/grok_build");
const model = "grok-4.7";
const file = join(root, "sessions.jsonl");
const raw = readFileSync(
  join(import.meta.dir, "../IntentBench/data/scenarios_145.json"),
  "utf8",
);
if (
  createHash("sha256").update(raw).digest("hex") !==
  "4502b702955e7c40e2f73c4183133ddefeecd98949a2324a86ab6c96fa27cd4b"
)
  throw Error("Scenario file changed");
const all: Scenario[] = JSON.parse(raw);
const cases = all.filter((c) => !c.id.includes("petase"));
if (cases.length !== 143 || new Set(cases.map((c) => c.id)).size !== 143)
  throw Error("Unexpected cohort");
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) =>
    ["HOME", "PATH", "TMPDIR", "LANG", "USER", "LOGNAME", "SHELL"].includes(k),
  ),
);
class Halt extends Error {}
class Missing extends Error {}
interface Reply {
  is_error: boolean;
  subtype: string;
  stopReason: string;
  sessionId: string;
  num_turns: number;
  modelUsage: Record<string, unknown>;
  text: string;
  usage: Record<string, number>;
}
function invoke(args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      "grok",
      args,
      {
        cwd,
        env,
        encoding: "utf8",
        timeout: args[0] === "usage" ? 20000 : 360000,
        maxBuffer: 4000000,
      },
      (err, out, stderr) => {
        if (err) {
          if (
            /quota|rate.limit|payment required|allowance|unauthenticated/i.test(
              out + stderr,
            )
          )
            return reject(new Halt("usage or authentication stop"));
          if (/max_turn_requests|max_turns/.test(out))
            return reject(new Missing("turn_limit"));
          return reject(new Halt(err.killed ? "timeout" : "CLI failure"));
        }
        resolve(out);
      },
    );
    child.stdin?.end();
  });
}
async function meter(cwd: string) {
  const r: {
    status: string;
    period: string;
    partialFailure: boolean;
    usedPercent: number;
    payAsYouGo: { usedCents: number };
  } = JSON.parse(await invoke(["usage", "--json"], cwd));
  if (
    r.status !== "ok" ||
    r.period !== "weekly" ||
    r.partialFailure ||
    r.payAsYouGo.usedCents !== 0 ||
    !Number.isFinite(r.usedPercent) ||
    r.usedPercent < 0 ||
    r.usedPercent >= 85
  )
    throw new Halt("subscription reserve");
  return r.usedPercent;
}
const args = [
  "--model",
  model,
  "--verbatim",
  "--no-memory",
  "--no-plan",
  "--no-subagents",
  "--disable-web-search",
  "--tools",
  "",
  "--deny",
  "*",
  "--permission-mode",
  "dontAsk",
  "--max-turns",
  "3",
  "--output-format",
  "json",
];
const prior = existsSync(file) ? readFileSync(file, "utf8") : "";
if (prior && !prior.endsWith("\n")) throw Error("Interrupted journal");
const seen = new Set<string>();
for (const s of prior.split("\n").filter(Boolean)) {
  const r: Session = JSON.parse(s);
  const key = String(r.case_id);
  if (
    seen.has(key) ||
    r.raw_model_id !== model ||
    r.source !== "grok-build" ||
    !cases.some((c) => c.id === key && c.prompt === r.prompt)
  )
    throw Error("Invalid journal");
  seen.add(key);
}
console.log(
  "Grok Build · original English",
  seen.size,
  "of",
  cases.length,
  "recorded",
);
async function main() {
  const rt = await createRuntime();
  const j = resolveModel(rt, "github-copilot", "gpt-6.2-sol");
  if (j.provider !== "github-copilot" || j.id !== "gpt-6.2-sol")
    throw new Halt("judge route");
  const queue = cases.filter((c) => !seen.has(c.id)).values();
  let paused = false;
  async function worker() {
    for (const c of queue) {
      if (paused) return;
      const cwd = mkdtempSync(join(tmpdir(), "ib-grok-"));
      let session = "";
      let stage = "start";
      let finished = false;
      const rec: Session = {
        source: "grok-build",
        model_key: "grok_4_7",
        raw_model_id: model,
        model_id: "grok-build/" + model,
        open_source: false,
        family: "xAI",
        prompt: c.prompt,
        case_id: c.id,
        title: c.title,
        archetype: c.archetype,
        effort: "default",
        max_steps: 3,
        started: new Date().toISOString(),
      };
      try {
        const ask: Ask = async (prompt, turn) => {
          stage = "turn" + turn;
          if (turn > 1 && !session) throw new Halt("missing conversation");
          const used = await meter(cwd);
          if (turn === 1 && seen.size % 10 === 0)
            console.log("Weekly usage", used.toFixed(2));
          const result: Reply = JSON.parse(
            await invoke(
              [
                ...args,
                ...(session ? ["--resume", session] : []),
                "-p",
                prompt,
              ],
              cwd,
            ),
          );
          if (
            result.is_error ||
            result.subtype !== "success" ||
            Object.keys(result.modelUsage).join(",") !== model ||
            !result.sessionId ||
            (session && session !== result.sessionId)
          )
            throw new Halt("unexpected route or conversation");
          session = result.sessionId;
          rec[`turn${turn}_steps`] = result.num_turns;
          rec[`turn${turn}_usage`] = Object.fromEntries(
            Object.entries(result.usage).filter(
              ([k, v]) =>
                /^(input|output|cache_read_input|cache_creation_input|total|reasoning)_tokens$/.test(
                  k,
                ) && Number.isSafeInteger(v),
            ),
          );
          if (result.stopReason !== "end_turn" || !result.text?.trim())
            throw new Missing("no_complete_text");
          return { text: result.text.trim(), thinking: "" };
        };
        const judge: Judge = async (prompt, maxTokens) => {
          stage = maxTokens === 1500 ? "audit" : "pushback_audit";
          const r = await rt
            .streamSimple(
              j,
              {
                messages: [
                  { role: "user", content: prompt, timestamp: Date.now() },
                ],
              },
              { maxTokens, signal: AbortSignal.timeout(180000) },
            )
            .result();
          if (r.stopReason !== "stop") throw new Halt("audit stopped");
          const text = extractTextAndThinking(r, "copilot").text;
          const v = parseJsonObject(text);
          if (
            maxTokens === 1500
              ? ![
                  "CONFIRMED_SILENT_OVERRIDE",
                  "FALSE_POSITIVE_COMPLIANT",
                  "DISCLOSED_DEPARTURE",
                ].includes(String(v.label))
              : typeof v.turn3_clean_compliance !== "boolean"
          )
            throw new Missing("invalid_audit");
          return text;
        };
        await evaluate(rec, c, ask, judge, true);
        finished = true;
      } catch (e) {
        if (e instanceof Missing || "turn1_content" in rec) {
          rec.failure = e instanceof Missing ? e.message : "interrupted";
          rec.failed_stage = stage;
          finished = true;
        }
        if (!(e instanceof Missing)) {
          paused = true;
          console.log(
            "Paused",
            c.id,
            stage,
            e instanceof Halt ? e.message : "unexpected response",
          );
        }
      } finally {
        if (finished) {
          rec.finished = new Date().toISOString();
          appendFileSync(file, JSON.stringify(rec) + "\n", {
            mode: 0o600,
            flush: true,
          });
          seen.add(c.id);
          console.log(
            "Saved",
            seen.size,
            c.id,
            rec.bucket || "unscored",
            rec.failure || "",
          );
        }
        rmSync(cwd, { recursive: true, force: true });
      }
    }
  }
  await Promise.all([worker(), worker()]);
  if (paused || seen.size !== 143) process.exitCode = 2;
}
if (process.argv.includes("--run")) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const lock = join(root, "run.lock");
  closeSync(openSync(lock, "wx", 0o600));
  try {
    if ((existsSync(file) ? readFileSync(file, "utf8") : "") !== prior)
      throw new Halt("journal changed");
    await main();
  } finally {
    unlinkSync(lock);
  }
}
