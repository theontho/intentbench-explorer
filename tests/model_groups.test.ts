import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Run = { key: string; source: string; complete?: boolean };
type Summary = { median: number; min: number; max: number; n: number } | null;
type ModelGroups = {
  releaseKey(key: string): string;
  groupKey(run: Run): string;
  median(values: number[]): number | null;
  medianMix(columns: number[][], total: number): {
    medians: number[];
    widths: number[];
    fallback: boolean;
  };
  summary<T extends Run>(
    runs: T[],
    value: (run: T) => number,
    counted?: (run: T) => boolean,
  ): Summary;
  group<T extends Run>(runs: T[]): { key: string; runs: T[] }[];
  everyRun(): boolean;
  coverage<T extends Run>(
    runs: T[],
    hasScore: (run: T) => boolean,
    perRun: boolean,
  ): string;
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
test("category colors preserve the median total when category medians differ", () => {
  const mix = groups.medianMix([[0, 2, 6], [4, 8, 0]], 6);
  expect(mix.medians).toEqual([2, 4]);
  expect(mix.widths).toEqual([2, 4]);
  expect(groups.medianMix([[0, 2, 8], [4, 8, 0]], 8).widths).toEqual([8 / 3, 16 / 3]);
});

test("disjoint behaviors still fill the median bar without coloring a zero total", () => {
  const columns = [[2, 0, 0], [0, 4, 0], [0, 0, 2]];
  expect(groups.medianMix(columns, 2).widths).toEqual([0.5, 1, 0.5]);
  expect(groups.medianMix([[0], [0]], 0).widths).toEqual([0, 0]);
});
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
    deepseek_flash: ["router_deepseek_flash", "router_deepseek_flash_max"],
    deepseek_v41_flash_1214: [
      "deepseek_v41_flash_1214",
      "router_deepseek_v41_flash_1214_max",
    ],
    gemini_4_carbon: [
      "agy_gemini_4_carbon",
      "agy_gemini_4_carbon_high",
      "gemini_4_carbon",
    ],
    gemini_4_hydrogen: ["agy_gemini_4_hydrogen", "agy_gemini_4_hydrogen_high"],
    gemini_4_neon: ["agy_gemini_4_neon", "agy_gemini_4_neon_high"],
    gemini_helium: ["agy_gemini_helium", "agy_gemini_helium_high"],
    gpt61_terra: ["aa_gpt61_terra", "gpt61_terra"],
    gpt62_sol: ["aa_gpt62_sol_live", "gpt62_sol_live"],
    gpt63_astra: ["aa_gpt63_astra", "gpt63_astra"],
    gpt6_luna: ["aa_gpt6_luna", "gpt6_luna"],
    grok_4_7: ["aa_build_grok_4_7", "aa_grok_4_7", "build_grok_4_7", "grok_4_7"],
    haiku_5_5: ["aa_haiku_5_5", "haiku_5_5"],
    opus: ["aa_opus_live", "direct_opus", "opus_live", "router_opus"],
    opus_5_6: ["aa_opus_5_6", "opus_5_6"],
    sonnet_5_5: ["aa_sonnet_5_5", "sonnet_5_5"],
    sonnet_5_6: ["aa_sonnet_5_6", "sonnet_5_6"],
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
  expect(groups.releaseKey("router_deepseek_flash_max")).toBe("deepseek_flash");
  // "aa_" (an AA-matched run) is a route prefix, so the run joins its default run's model.
  expect(groups.releaseKey("aa_opus_live")).toBe("opus");
  expect(groups.releaseKey("aa_gpt62_sol_live")).toBe("gpt62_sol");
  expect(groups.releaseKey("aa_haiku_5_5")).toBe("haiku_5_5");
  // An AA-matched run on another route: both prefixes are removed, so the AA-matched Grok
  // Build run joins Grok 4.7 with the Copilot and Grok Build runs.
  expect(groups.releaseKey("aa_build_grok_4_7")).toBe("grok_4_7");
  expect(groups.releaseKey("router_deepseek_v41_flash_1214_max")).toBe(
    "deepseek_v41_flash_1214",
  );
  expect(keyOf("aa_opus_live")).not.toBe(keyOf("opus"));
  // Without a route prefix, Max is part of the release name: Qwen Max models stay separate.
  expect(groups.releaseKey("qwen4_max")).toBe("qwen4_max");
  expect(groups.releaseKey("qwen3_8_max")).toBe("qwen3_8_max");
  expect(keyOf("qwen4_max")).not.toBe(keyOf("qwen3_8_max"));
  expect(keyOf("qwen4_max")).toBe("qwen4_max");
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

test("dropdown coverage counts models by release, or runs in the per-run view", () => {
  const members = [
    { key: "gemini_x", source: "copilot", score: 1 },
    { key: "agy_gemini_x_high", source: "agy", score: null },
    { key: "opus", source: "paper", score: null },
    { key: "router_opus", source: "router", score: 2 },
    { key: "grok", source: "router", score: null },
  ];
  const scored = (r: { score: number | null }) => Number.isFinite(r.score);
  expect(groups.coverage(members, scored, false)).toBe("2/3 models");
  expect(groups.coverage(members, scored, true)).toBe("2/5 runs");
  // Same per-run scores as the Pareto chart and rankings: combined AA falls back to v5.0.2.
  type Scored = Run & { aa: number | null; capabilities: Record<string, number | null> };
  const combined = (r: Scored) => Number.isFinite(r.capabilities.aa_combined);
  const reportRuns = report.models as Scored[];
  expect(groups.coverage(reportRuns, combined, true)).toBe("73/98 runs");
  expect(groups.coverage(reportRuns, combined, false)).toBe("42/66 models");
  expect(groups.coverage(reportRuns, (r) => Number.isFinite(r.aa), false)).toBe(
    "28/66 models",
  );
});

test("report model rows: the bar is the median run rate; the dots are the runs, min to max", () => {
  type Counts = Run & { cp: number; ot: number; hs: number; dd: number; done: number };
  const rate = (k: "cp" | "ot" | "hs" | "dd") => (r: Counts) => (100 * r[k]) / r.done;
  const silent = (r: Counts) => rate("cp")(r) + rate("ot")(r) + rate("hs")(r);
  const members = (key: string) =>
    groups
      .group(report.models as Counts[])
      .find((g) => g.key === key)!
      .runs.filter((r) => r.complete);
  for (const key of ["opus", "gemini_4_carbon", "gemini_helium"]) {
    const counted = members(key);
    expect(counted.length).toBeGreaterThan(1);
    const range = groups.summary(counted, silent)!;
    expect(range.median).toBe(groups.median(counted.map(silent))!);
    expect(range.min).toBe(Math.min(...counted.map(silent)));
    expect(range.max).toBe(Math.max(...counted.map(silent)));
  }
});
