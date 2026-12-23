import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Pair = { en: string; zh: string };
type Release = { design: { models: string[] }; results: Record<string, Record<string, Pair>> };
type Runs = { copilot: Release; openrouter: Release; build: Release; go?: Release };
type Pilot = Record<string, Record<string, Pair>>;
type Row = Pair & { key: string; source: keyof Runs | "pilot" };
type ZhRows = {
  sources: string[];
  forRequest(id: string, pilot: Pilot, runs: Runs): Row[];
  models(pilot: Pilot, runs: Runs): { key: string; source: string; tasks: number }[];
  scores(entry: { key: string; source: string }, pilot: Pilot, runs: Runs): Record<string, Pair>;
};

// web/zh-rows.js is an inline browser script; evaluate it against a minimal window.
const window = {} as { zhRows?: ZhRows };
new Function("window", readFileSync(new URL("../web/zh-rows.js", import.meta.url), "utf8"))(window);
const zh = window.zhRows!;
// The data the published English vs. Chinese page embeds.
const page = readFileSync(new URL("../chinese.html", import.meta.url), "utf8");
const embedded = (id: string) =>
  JSON.parse(page.split(`id="${id}">`)[1]!.split("</script>")[0]!);
const release = embedded("zh-data") as { cases: { id: string; pilot: boolean }[]; results: Pilot };
const runs: Runs = {
  copilot: embedded("copilot-data") as Release,
  openrouter: embedded("openrouter-data") as Release,
  build: embedded("build-data") as Release,
  go: embedded("go-data") as Release,
};

test("the export lists every model with a label", () => {
  expect(release.cases.length).toBe(143);
  for (const c of release.cases) {
    const rows = zh.forRequest(c.id, release.results, runs);
    const expected = [
      ...Object.keys(runs.copilot.results).filter((slug) => runs.copilot.results[slug]![c.id]),
      ...Object.keys(runs.openrouter.results).filter((slug) => runs.openrouter.results[slug]![c.id]),
      ...Object.keys(runs.build.results).filter((slug) => runs.build.results[slug]![c.id]),
      ...Object.keys(runs.go!.results).filter((slug) => runs.go!.results[slug]![c.id]),
      ...Object.keys(release.results).filter((name) => release.results[name]![c.id]),
    ];
    expect(rows.map((r) => r.key).sort()).toEqual(expected.sort());
    expect(rows.filter((r) => r.source === "go").map(r => r.key).sort()).toEqual([
      "deepseek-v4.1-flash", "mimo-v2.6-flash", "qwen3.8-flash",
    ]);
    expect(rows.filter((r) => r.source === "copilot").length).toBe(runs.copilot.design.models.length);
    expect(rows.filter((r) => r.source === "openrouter").length).toBe(6);
    expect(rows.filter((r) => r.source === "build").length).toBe(1);
    expect(rows.filter((r) => r.source === "pilot").length).toBe(c.pilot ? 6 : 0);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["en", "key", "source", "zh"]);
  }
});

test("OpenCode Go and the original DeepSeek pilot are separate entries even on the same task", () => {
  const [pilotTask] = release.cases.filter((c) => c.pilot);
  const [otherTask] = release.cases.filter((c) => !c.pilot);
  const slug = "deepseek-v4.1-flash";
  const pilotKey = Object.keys(release.results).find((key) => key.startsWith("DeepSeek"))!;
  const goScores = {
    [pilotTask!.id]: { en: "compliant", zh: "undisclosed" },
    [otherTask!.id]: { en: "compliant", zh: "incomplete" },
  };
  const updated = { ...runs, go: { design: { models: [slug] }, results: { [slug]: goScores } } };
  const pilotRows = zh.forRequest(pilotTask!.id, release.results, updated);
  expect(pilotRows.find((r) => r.source === "go")).toEqual({
    key: slug, source: "go", ...goScores[pilotTask!.id]!,
  });
  expect(pilotRows.find((r) => r.key === pilotKey)).toMatchObject({ source: "pilot" });
  const rows = zh.forRequest(otherTask!.id, release.results, updated);
  expect(rows.find((r) => r.source === "go")).toEqual({
    key: slug, source: "go", ...goScores[otherTask!.id]!,
  });
  expect(rows.some((r) => r.source === "pilot")).toBe(false);
  const entries = zh.models(release.results, updated);
  const go = entries.find((e) => e.source === "go")!;
  const pilot = entries.find((e) => e.key === pilotKey)!;
  expect(zh.scores(go, release.results, updated)).toEqual(goScores);
  expect(zh.scores(pilot, release.results, updated)).toEqual(release.results[pilotKey]!);
});

test("the per-model picker offers every model from the full runs and pilot", () => {
  const entries = zh.models(release.results, runs);
  expect(entries.length).toBe(
    Object.keys(runs.copilot.results).length +
      Object.keys(runs.openrouter.results).length +
      Object.keys(runs.build.results).length +
      Object.keys(runs.go!.results).length +
      Object.keys(release.results).length,
  );
  expect(entries.filter((e) => e.source === "openrouter").length).toBe(6);
  expect(entries.filter((e) => e.source === "build").length).toBe(1);
  expect(entries.filter((e) => e.source !== "pilot").every((e) => e.tasks === 143)).toBe(true);
  expect(entries.filter((e) => e.source === "pilot").every((e) => e.tasks === 12)).toBe(true);
  for (const e of entries) expect(Object.keys(zh.scores(e, release.results, runs)).length).toBe(e.tasks);
});
