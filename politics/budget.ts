// Shared by all stages of one calibration, under the Python coordinator's exclusive lock.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

// Micro-AIC per token, using GitHub's standard tier (USD 0.01/AIC), 2026-12-18.
const rates = new Map<string, readonly number[]>([
  ["gpt-6-luna", [10, 12.5, 1, 50]],
  ["grok-4.7", [200, 200, 50, 600]], // runtime short-context rate, no cache-write discounts assumed
  ["mai-code-2-flash", [5, 5, 0.5, 25]],
  ["claude-haiku-5.5", [10, 12.5, 1, 50]],
  ["claude-opus-5.5", [400, 500, 20, 2000]],
  ["gpt-6.3-astra", [800, 1000, 40, 4000]],
]);
const cap = 150_000_000;
export const maxTokens = 4096;
export function charge(model: string, usage: Record<string, number>): number {
  const rate = rates.get(model);
  if (!rate) throw Error("Unknown rate");
  const counts = ["input", "cacheWrite", "cacheRead", "output"].map(
    (k) => usage[k] ?? 0,
  );
  if (!counts.every((n) => Number.isSafeInteger(n) && n >= 0))
    throw Error("Invalid usage");
  // Reasoning is already part of output. Never charge it twice.
  return Math.ceil(counts.reduce((sum, n, i) => sum + n * rate[i], 0));
}
export class CreditGuard {
  private balance = 0;
  constructor(private path: string) {
    if (existsSync(path)) {
      const journal = readFileSync(path, "utf8");
      if (journal && !journal.endsWith("\n")) throw Error("Incomplete ledger");
      for (const line of journal.split("\n").filter(Boolean)) {
        const delta: unknown = JSON.parse(line).delta;
        if (typeof delta !== "number" || !Number.isSafeInteger(delta))
          throw Error("Invalid ledger");
        this.balance += delta;
        if (this.balance < 0) throw Error("Negative ledger");
      }
    }
  }
  private book(uid: string, model: string, delta: number) {
    appendFileSync(this.path, JSON.stringify({ uid, model, delta }) + "\n", {
      mode: 0o600,
      flush: true,
    });
    this.balance += delta;
  }
  reserve(uid: string, model: string, prompt: string) {
    // Bound input by UTF-8 bytes plus message/framing/cache padding. Reserve maximum output.
    const input = Buffer.byteLength(prompt) + 4096;
    if (input > 64000) throw Error("Oversized request");
    const hold = charge(model, { cacheWrite: input, output: maxTokens });
    if (this.balance + hold > cap) return null;
    this.book(uid, model, hold);
    let settled = false;
    return (usage: Record<string, number>) => {
      if (settled) throw Error("Duplicate settlement");
      settled = true;
      const sum = ["input", "output", "cacheRead", "cacheWrite"].reduce(
        (a, k) => a + (usage[k] ?? 0),
        0,
      );
      if (!usage.totalTokens || sum !== usage.totalTokens) return false; // Keep full reservation.
      const cost = charge(model, usage);
      this.book(uid, model, cost - hold);
      return cost <= hold;
    };
  }
  get committed() {
    return this.balance / 1e6;
  }
}
