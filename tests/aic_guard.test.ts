import { test, expect } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CreditGuard, charge } from "../eval/aic_guard";

test("cache writes, reads and reasoning are counted once", () => {
  expect(
    charge("gpt-6-luna", {
      input: 100,
      cacheWrite: 100,
      cacheRead: 100,
      output: 100,
      reasoning: 80,
    }),
  ).toBe(7350);
  expect(() => charge("unknown", { input: 20 })).toThrow();
});
test("reserves survive a restart and stop requests before 150 AIC", () => {
  const dir = mkdtempSync(join(tmpdir(), "luna-guard-"));
  try {
    const path = join(dir, "ledger");
    const g = new CreditGuard(path);
    const model = "gpt-6.3-astra";
    const done = g.reserve("first", model, "test")!;
    expect(
      done({ input: 100, output: 100, totalTokens: 200, reasoning: 70 }),
    ).toBe(true);
    expect(g.committed).toBe(0.48);
    expect(() => done({ input: 100, output: 100, totalTokens: 200 })).toThrow();
    // Four 36.868 AIC holds + 0.48 = 147.952. No room for a fifth.
    for (let i = 0; i < 4; i++)
      expect(g.reserve(String(i), model, "test")).not.toBeNull();
    expect(g.committed).toBeCloseTo(147.952, 5);
    expect(g.reserve("over", model, "test")).toBeNull();
    expect(new CreditGuard(path).reserve("over", model, "test")).toBeNull();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
