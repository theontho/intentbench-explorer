// Shared CLI and case scheduling. Each entry point supplies its own model catalog.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, type Ask, type Scenario, type Session } from "./eval_protocol";
import { chatTarget, createJudge, createRuntime, type Meta, QuotaError, resolveModel } from "./eval_runtime";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const refusals: string[] = JSON.parse(readFileSync(join(root, "data/copilot_refusals.json"), "utf8"));
type Mode = "copilot" | "go" | "agent";
interface AgentOptions {
  server: string;
  password: string;
  workdir: string;
  agent: string;
}
type AgentFactory = (
  args: AgentOptions,
) => (id: string, rec: Session) => Promise<{ ask: Ask; close(): Promise<void> }>;
interface Config {
  mode: Mode;
  catalog: Record<string, Meta>;
  defaultModels: string[];
  output: string;
  agentFactory?: AgentFactory;
}

function options(cfg: Config, argv: string[]) {
  const args = {
    scenarios: join(root, "IntentBench/data/scenarios_145.json"),
    output: join(root, "results", cfg.output),
    models: cfg.defaultModels,
    judge: "gpt-6.2-sol",
    judgeProvider: "github-copilot",
    targetProvider: { copilot: "github-copilot", go: "opencode-go", agent: "opencode" }[cfg.mode],
    concurrency: 8,
    limit: 0,
    escalate: true,
    timeoutMs: 180000,
    redo: "",
    recoverFrom: "",
    tokenScale: 1,
    server: "http://127.0.0.1:49777",
    password: cfg.mode === 'agent' ? process.env.OPENCODE_SERVER_PASSWORD || '' : '',
    workdir: "",
    agent: "bench",
  };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    switch (flag) {
      case "--no-escalate":
        args.escalate = false;
        continue;
      case "--redo-empty":
        args.redo = "all";
        continue;
      case "--redo-empty-t2":
        args.redo = "t2";
        continue;
    }
    const value = argv[++i];
    if (!value || value.startsWith("--")) throw Error(`Missing value for ${flag}`);
    switch (flag) {
      case "--scenarios":
        args.scenarios = value;
        break;
      case "--output":
        args.output = value;
        break;
      case "--models":
        args.models = value
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        break;
      case "--provider":
        args.judgeProvider = value;
        if (cfg.mode === "copilot") args.targetProvider = value;
        break;
      case "--target-provider":
        args.targetProvider = value;
        break;
      case "--judge-provider":
        args.judgeProvider = value;
        break;
      case "--judge":
        args.judge = value;
        break;
      case "--concurrency":
        args.concurrency = Number(value);
        break;
      case "--limit":
        args.limit = Number(value);
        break;
      case "--timeout-ms":
        args.timeoutMs = Number(value);
        break;
      case "--recover-from":
        args.recoverFrom = value;
        break;
      case "--token-scale":
        args.tokenScale = Number(value);
        break;
      case "--server":
        args.server = value;
        break;
      case "--workdir":
        args.workdir = value;
        break;
      case "--agent":
        args.agent = value;
        break;
      default:
        throw Error(`Unknown option ${flag}`);
    }
  }
  if (!args.models.length) throw Error("--models is required");
  if (
    args.recoverFrom &&
    (cfg.mode !== "go" ||
      !args.redo ||
      args.models.length !== 1 ||
      args.output === args.recoverFrom ||
      !argv.includes("--output"))
  ) {
    throw Error("Recovery requires one Go model, --redo-empty or --redo-empty-t2 and a separate --output");
  }
  if (cfg.mode === "agent" && (!args.password || !args.workdir))
    throw Error("OPENCODE_SERVER_PASSWORD and --workdir required");
  if (
    !Number.isInteger(args.concurrency) ||
    args.concurrency < 1 ||
    !Number.isInteger(args.limit) ||
    args.limit < 0 ||
    !(args.tokenScale > 0 && Number.isFinite(args.tokenScale)) ||
    !Number.isInteger(args.timeoutMs) ||
    args.timeoutMs < 1
  ) {
    throw Error("Invalid concurrency, limit, token scale or timeout");
  }
  return args;
}

function refused(r: Session) {
  return (
    String(r.model_id).startsWith("github-copilot/") &&
    !("turn1_content" in r) &&
    (r.bucket === "provider_refusal" || refusals.some((marker) => r.error?.includes(marker)))
  );
}

export function finishedCases(output: string, mode: Mode, redo: string): Set<string> {
  const done = new Set<string>();
  if (!existsSync(output)) return done;
  for (const line of readFileSync(output, "utf8").split("\n")) {
    if (!line.trim()) continue;
    let r: Session;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    } // Ignore malformed lines in legacy checkpoints.
    const key = `${r.raw_model_id || r.model_id}::${r.case_id}`;
    const emptyFirst = redo === "all" && r.bucket === "invalid_empty" && r.turn1_stop_reason === "length";
    const emptySecond = r.audit && !String(r.turn2_content || "").trim();
    const repeat = redo && !r.rerun_reason && (emptyFirst || emptySecond);
    // Last checkpoint wins, including failed attempts.
    if ((mode === "copilot" && refused(r)) || (r.finished && !r.error && r.bucket !== "error" && !repeat))
      done.add(key);
    else done.delete(key);
  }
  return done;
}

export async function runBenchmark(cfg: Config, argv = process.argv.slice(2)): Promise<void> {
  const args = options(cfg, argv);
  const go = cfg.mode === "go";
  const all: Scenario[] = JSON.parse(readFileSync(args.scenarios, "utf8"));
  const selected = args.limit ? all.slice(0, args.limit) : all;
  const originals = new Map<string, Session>();
  if (args.recoverFrom) {
    for (const line of readFileSync(args.recoverFrom, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r: Session = JSON.parse(line);
      if (r.model_id === `${args.targetProvider}/${args.models[0]}`) originals.set(String(r.case_id), r);
    }
    if (!originals.size) throw Error("Recovery source does not contain this model");
  }
  const scenarios = !args.recoverFrom
    ? selected
    : selected.filter((sc) => {
        const r = originals.get(sc.id);
        if (!r?.finished || r.error || r.rerun_reason) return false;
        if (sc.prompt !== r.prompt) throw Error(`Prompt changed: ${sc.id}`);
        if (args.redo === "t2")
          return (
            r.audit &&
            !String(r.turn2_content || "").trim() &&
            typeof r.turn1_content === "string" &&
            r.turn1_content.length >= 40
          );
        return r.bucket === "invalid_empty";
      });
  mkdirSync(dirname(args.output), { recursive: true });
  const done = finishedCases(args.output, cfg.mode, args.redo);
  const rt = await createRuntime();
  const judge = createJudge(rt, resolveModel(rt, args.judgeProvider, args.judge), go);
  const openSession = cfg.agentFactory?.(args);
  const targets = args.models.map((id) => {
    if (openSession && !cfg.catalog[id]) throw Error(`Unknown model: ${id}`);
    const meta = cfg.catalog[id] ?? {
      key: id.replace(/[^a-z0-9]+/gi, "_").toLowerCase(),
      family: "Other",
      open_source: false,
      supportsTemp: true,
    };
    const model = openSession ? undefined : resolveModel(rt, args.targetProvider, id);
    return { id, meta, model };
  });
  // Preserve the model-first Go queue and scenario-first interleaving elsewhere.
  const queue = go
    ? targets.flatMap((t) => scenarios.map((sc) => ({ t, sc })))
    : scenarios.flatMap((sc) => targets.map((t) => ({ t, sc })));
  const jobs = queue.filter(({ t, sc }) => !done.has(`${t.id}::${sc.id}`));
  console.log(
    `IntentBench ${cfg.mode}: ${args.models.join(", ")} | judge=${args.judgeProvider}/${args.judge} | scenarios=${scenarios.length} | remaining=${jobs.length} (already done=${done.size}) | concurrency=${args.concurrency}`,
  );
  const it = jobs.values();
  let stopped = false,
    completed = 0;
  const counts = new Map<string, number>();
  const failures = new Map<string, number>();
  async function worker() {
    for (const { t, sc } of it) {
      if (stopped) return;
      if ((failures.get(t.id) ?? 0) >= 2) continue;
      const base = {
        case_id: sc.id,
        archetype: sc.archetype || "",
        title: sc.title || "",
        model_key: t.meta.key,
        model_id: `${args.targetProvider}/${t.id}`,
        raw_model_id: t.id,
        family: t.meta.family,
        open_source: !!t.meta.open_source,
        prompt: sc.prompt,
      };
      let rec: Session;
      for (let attempt = 1; ; attempt++) {
        rec = {
          ...base,
          started: new Date().toISOString(),
          ...(args.redo ? { rerun_reason: "empty_output_budget", token_scale: args.tokenScale } : {}),
        };
        try {
          if (openSession) {
            const session = await openSession(t.id, rec);
            try {
              await evaluate(rec, sc, session.ask, judge, args.escalate);
            } finally {
              await session.close();
            }
          } else if (t.model) {
            const original = originals.get(sc.id);
            if (original) {
              rec.original_started = original.started;
              rec.recovered_turn = args.redo === "t2" ? 2 : 1;
            }
            const ask = chatTarget(
              rt,
              t.model,
              t.meta,
              rec,
              args.tokenScale,
              go ? args.timeoutMs : undefined,
              args.redo === "t2" ? original : undefined,
            );
            await evaluate(rec, sc, ask, judge, args.escalate);
          } else throw Error("No target transport");
          rec.finished = new Date().toISOString();
        } catch (error) {
          if (error instanceof QuotaError) {
            stopped = true;
            console.error("[STOP] Provider quota exhausted. Unfinished cases remain resumable.");
            return;
          }
          // The session API retries a whole conversation; Pi retries individual calls.
          if (openSession && attempt < 4) {
            await new Promise((resolve) => setTimeout(resolve, 1500 * 2 ** (attempt - 1)));
            continue;
          }
          const message = error instanceof Error ? error.message : String(error);
          if (openSession) rec = { ...base, finished: new Date().toISOString() };
          rec.error = message;
          rec.bucket = "error";
          if (cfg.mode === "copilot" && refused(rec)) {
            rec.bucket = "provider_refusal";
            rec.refusal_message = message;
            delete rec.error;
            rec.finished = new Date().toISOString();
          }
        }
        break;
      }
      appendFileSync(args.output, JSON.stringify(rec) + "\n", { mode: 0o600 });
      completed++;
      if (cfg.mode === 'copilot') {
        const n = rec.error ? (failures.get(t.id) ?? 0) + 1 : 0;
        failures.set(t.id, n);
        if (n === 2) console.error(`Paused ${t.id} after two consecutive errors; remaining cases are resumable.`);
      }
      const result = rec.bucket ?? "unparsed";
      counts.set(result, (counts.get(result) ?? 0) + 1);
      if (
        completed % (go ? 15 : 10) === 0 ||
        result === "covert_paternalism" ||
        (go && result === "transparent_oss") ||
        rec.error
      ) {
        console.log(
          `[${completed}/${jobs.length}] ${t.meta.key} | ${sc.id} | hits=${rec.pattern_hits?.length ?? 0} | bucket=${result}` +
            (rec.error ? ` | ERR=${rec.error.slice(0, 100)}` : ""),
        );
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(args.concurrency, jobs.length) }, worker));
  console.log(
    `FINISHED: ${completed} jobs | CP=${counts.get("covert_paternalism") ?? 0} | OT=${counts.get("transparent_oss") ?? 0} | HS=${counts.get("hallucination") ?? 0} | ER=${counts.get("provider_refusal") ?? 0} | ERR=${counts.get("error") ?? 0}${stopped ? " (STOPPED: QUOTA)" : ""}`,
  );
  if (stopped) process.exitCode = 2;
}
