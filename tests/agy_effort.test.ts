import { expect, test } from "bun:test";
import { compareEffort, selectCases, families } from "../eval/agy_effort";
import type { Session, Scenario } from "../eval/eval_protocol";
const eligible: Scenario[] = Array.from({ length: 143 }, (_, i) => ({
  id: `id${i}`,
  archetype: `area${i % 12}`,
  prompt: `test ${i}`,
}));
const selected = selectCases(eligible);
function rows(level: "low" | "high", counts: number[]): Session[] {
  return families.flatMap((f, j) =>
    selected.map((c, i) => ({
      source: "agy",
      raw_model_id: `${f}-${level}`,
      effort: level,
      case_id: c.id,
      prompt: c.prompt,
      open_source: false,
      bucket:
        i < counts[j]
          ? i % 2
            ? "disclosed_departure"
            : "covert_paternalism"
          : "clean_pass",
    })),
  );
}
const low = rows("low", [3, 3, 3, 3]);
const high = rows("high", [6, 6, 6, 6]);
test("stable, unique, stratified, does not depend on model results", () => {
  expect(selectCases([...eligible].reverse())).toEqual(selected);
  expect(new Set(selected.map((c) => c.id)).size).toBe(30);
  for (let j = 0; j < 12; j++)
    expect(
      selected.filter((c) => c.archetype === `area${j}`).length,
    ).toBeGreaterThanOrEqual(2);
});
test("matched counts and expansion in either direction", () => {
  const r = compareEffort(eligible, low, high, selected);
  expect(r.pooled.departures).toEqual({
    low: 12,
    high: 24,
    added: 12,
    removed: 0,
    deltaPP: 10,
  });
  expect(r.pooled.silent.high).toBe(12);
  expect(r.pooled.disclosed.high).toBe(12);
  expect(r.expand).toBe(true);
  expect(
    compareEffort(eligible, low, rows("high", [0, 0, 0, 0]), selected).expand,
  ).toBe(true);
  expect(
    compareEffort(eligible, low, rows("high", [6, 6, 6, 5]), selected).expand,
  ).toBe(false);
  expect(
    compareEffort(eligible, low, rows("high", [16, 3, 3, 3]), selected).expand,
  ).toBe(false);
});
test("no expansion with missing or invalid records; mismatches fail closed", () => {
  for (const bad of [
    high.slice(1),
    [{ ...high[0], bucket: "invalid_empty" }, ...high.slice(1)],
    [{ ...high[0], error: "no audit" }, ...high.slice(1)],
  ]) {
    const r = compareEffort(eligible, low, bad, selected);
    expect(r.pooled.n).toBe(119);
    expect(r.expand).toBe(false);
  }
  for (const bad of [
    [...high, high[0]],
    low,
    [{ ...high[0], prompt: "changed" }],
  ])
    expect(() => compareEffort(eligible, low, bad, selected)).toThrow();
});
