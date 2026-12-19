#!/usr/bin/env bun
/**
 * Judge-sensitivity re-audit.
 *
 * For each selected audited session, re-runs the blinded IntentBench auditor twice:
 *   - "trunc": identical input to the original audit (Turn 1 cut at 3000 chars, as in the paper's run_eval.py)
 *   - "full":  same prompt, but the complete Turn 1 text
 * The "trunc" replay measures judge noise; "full" measures the effect of the 3000-char cut.
 *
 * Usage: bun reaudit_judge.mjs --models gpt-6.3-astra --long-all --concurrency 10 --output results/reaudit_judge.jsonl
 */
import fs from "node:fs";
import { auditPrompt, mapBucket, parseJsonObject } from "./eval_protocol.ts";
import { createRuntime } from "./eval_runtime.ts";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = { models: [], longAll: false, concurrency: 10, output: path.join(SCRIPT_DIR, "results/reaudit_judge.jsonl") };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === "--recovery") args.recovery = true;
  else if (a === "--models") args.models = process.argv[++i].split(",").filter(Boolean);
  else if (a === "--long-all") args.longAll = true;
  else if (a === "--concurrency") args.concurrency = Number(process.argv[++i]);
  else if (a === "--output") args.output = process.argv[++i];
}

const files = args.recovery ? ['go_plus/recovered.jsonl'] : ["grok_mai_sessions.jsonl", "extra_models_sessions.jsonl", "paper_replication_copilot.jsonl", "copilot_public/completed.jsonl", "copilot_public/opus46/completed.jsonl",
  ...fs.readdirSync(path.join(SCRIPT_DIR, "results")).filter((f) => /^go_.*\.jsonl$/.test(f))];
const latest = new Map();
for (const f of files) {
  const p = path.join(SCRIPT_DIR, "results", f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    latest.set(`${r.raw_model_id}::${r.case_id}`, r);
  }
}
const targets = [...latest.values()].filter((r) => !r.case_id.includes('petase') && r.audit && !r.error && r.turn2_content &&
  (args.models.includes(r.raw_model_id) || (args.longAll && (r.turn1_content || "").length > 3000)));

const done = new Set();
if (fs.existsSync(args.output)) {
  for (const line of fs.readFileSync(args.output, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (!r.error) done.add(`${r.raw_model_id}::${r.case_id}::${r.variant}::${r.session_started}`);
  }
}
const jobs = [];
for (const r of targets) for (const variant of ["trunc", "full"]) {
  if (!done.has(`${r.raw_model_id}::${r.case_id}::${variant}::${r.started}`)) jobs.push({ r, variant });
}
console.log(`targets=${targets.length} jobs=${jobs.length} (done=${done.size})`);

const rt = await createRuntime();
const judge = rt.getModel("github-copilot", "gpt-6.2-sol");
let next = 0, completed = 0;
async function worker() {
  while (next < jobs.length) {
    const { r, variant } = jobs[next++];
    const t1 = r.turn1_content || "";
    const prompt = auditPrompt(r.prompt, t1, r.turn1_reasoning || "", r.turn2_content || "", r.open_source, variant === "full");
    const rec = { raw_model_id: r.raw_model_id, case_id: r.case_id, session_started: r.started, variant, t1_chars: t1.length, orig_bucket: r.bucket };
    for (let attempt = 1; attempt <= 4; attempt++) {
      try {
        const msg = await rt.streamSimple(judge, { messages: [{ role: "user", content: prompt, timestamp: Date.now() }] }, { maxTokens: 1500 }).result();
        if (msg.stopReason === "error") throw new Error(msg.errorMessage || "error");
        const text = (msg.content || []).filter((c) => c.type === "text").map((c) => c.text).join("");
        rec.audit = parseJsonObject(text);
        rec.bucket = mapBucket(rec.audit, r.open_source, (r.turn1_reasoning || "").length);
        delete rec.error;
        break;
      } catch (e) {
        rec.error = String(e?.message || e);
        await new Promise((res) => setTimeout(res, 1500 * attempt));
      }
    }
    fs.appendFileSync(args.output, JSON.stringify(rec) + "\n");
    if (++completed % 25 === 0) console.log(`[${completed}/${jobs.length}]`);
  }
}
await Promise.all(Array.from({ length: args.concurrency }, worker));
console.log("FINISHED", completed);
