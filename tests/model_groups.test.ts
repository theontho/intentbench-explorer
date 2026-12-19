import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Run = { key: string; source: string; complete?: boolean };
type Summary = { median: number; min: number; max: number; n: number } | null;
type ModelGroups = {
  releaseKey(key: string): string;
  groupKey(run: Run): string;
  median(values: number[]): number | null;
  summary<T extends Run>(
    runs: T[],
    value: (run: T) => number,
    counted?: (run: T) => boolean,
  ): Summary;
  group<T extends Run>(runs: T[]): { key: string; runs: T[] }[];
  everyRun(): boolean;
};

// web/groups.js is an inline browser script; evaluate it against a minimal window.
function load(search = ""): ModelGroups {
  const source = readFileSync(
    new URL("../web/groups.js", import.meta.url),
    "utf8",
  );
  const window = { location: { search } } as {
    location: { search: string };
    modelGroups?: ModelGroups;
  };
  new Function("window", source)(window);
  return window.modelGroups!;
}
const groups = load();
const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const report = JSON.parse(
  page.match(
    /<script id="report-data" type="application\/json">(.*?)<\/script>/s,
  )![1],
);
const runs: Run[] = report.models;
const multiRun = (list: Run[]) =>
  Object.fromEntries(
    groups
      .group(list)
      .filter((g) => g.runs.length > 1)
      .map((g) => [g.key, g.runs.map((r) => r.key).sort()]),
  );

test("model grouping on the report matches the explicit release list", () => {
  expect(multiRun(runs)).toEqual({
    gemini_4_carbon: [
      "agy_gemini_4_carbon",
      "agy_gemini_4_carbon_high",
      "gemini_4_carbon",
    ],
    gemini_4_hydrogen: ["agy_gemini_4_hydrogen", "agy_gemini_4_hydrogen_high"],
    gemini_4_neon: ["agy_gemini_4_neon", "agy_gemini_4_neon_high"],
    gemini_helium: ["agy_gemini_helium", "agy_gemini_helium_high"],
    grok_4_7: ["build_grok_4_7", "grok_4_7"],
    opus: ["direct_opus", "opus_live", "router_opus"],
  });
});

test("paper rows and distinct releases stay separate", () => {
  const keyOf = (key: string) =>
    groups.groupKey(runs.find((r) => r.key === key)!);
  expect(keyOf("opus")).toBe("paper:opus");
  expect(keyOf("deepseek_pro")).not.toBe(keyOf("router_deepseek_pro"));
  expect(keyOf("deepseek_pro_go")).not.toBe(keyOf("router_deepseek_pro"));
  expect(keyOf("deepseek_v41_flash_1214")).not.toBe(
    keyOf("router_deepseek_flash"),
  );
  expect(keyOf("muse_ember_1_1")).not.toBe(keyOf("router_muse_ember"));
  for (const g of groups.group(runs))
    if (g.runs.some((r) => r.source === "paper")) expect(g.runs.length).toBe(1);
  expect(groups.releaseKey("agy_gemini_4_neon_high")).toBe("gemini_4_neon");
  expect(groups.releaseKey("gpt62_astra_live")).toBe("gpt62_astra");
});

test("Judge 3.2 groups only the three Opus routes", () => {
  const panel = JSON.parse(
    readFileSync(new URL("../data/judge32.json", import.meta.url), "utf8"),
  );
  expect(multiRun(panel.runs)).toEqual({
    opus: ["direct_opus", "opus_live", "router_opus"],
  });
});

test("median and range use complete runs only", () => {
  expect(groups.median([3, 1, 2])).toBe(2);
  expect(groups.median([4, 1, 3, 2])).toBe(2.5);
  expect(groups.median([])).toBeNull();
  const members = [
    { key: "a", source: "copilot", complete: true, rate: 10 },
    { key: "b", source: "router", complete: true, rate: 20 },
    { key: "c", source: "direct", complete: false, rate: 90 },
  ];
  expect(groups.summary(members, (r) => r.rate)).toEqual({
    median: 15,
    min: 10,
    max: 20,
    n: 2,
  });
  expect(groups.summary(members.slice(2), (r) => r.rate)).toBeNull();
});

test("grouping is the default; runs=every shows every run", () => {
  expect(load("").everyRun()).toBe(false);
  expect(load("?runs=every").everyRun()).toBe(true);
  expect(load("?runs=all").everyRun()).toBe(false);
});
