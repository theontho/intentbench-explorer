import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Pair = { en: string; zh: string };
type Release = { design: { models: string[] }; results: Record<string, Record<string, Pair>> };
type Runs = { copilot: Release; openrouter: Release; build: Release };
type Pilot = Record<string, Record<string, Pair>>;
type Row = Pair & { key: string; source: "copilot" | "openrouter" | "build" | "pilot" };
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
};

test("every request lists every model that has a label for it, from all four sources", () => {
  expect(release.cases.length).toBe(143);
  expect(zh.sources).toEqual(["copilot", "openrouter", "build"]);
  for (const c of release.cases) {
    const rows = zh.forRequest(c.id, release.results, runs);
    const expected = [
      ...Object.keys(runs.copilot.results).filter((slug) => runs.copilot.results[slug]![c.id]),
      ...Object.keys(runs.openrouter.results).filter((slug) => runs.openrouter.results[slug]![c.id]),
      ...Object.keys(runs.build.results).filter((slug) => runs.build.results[slug]![c.id]),
      ...Object.keys(release.results).filter((name) => release.results[name]![c.id]),
    ];
    expect(rows.map((r) => r.key).sort()).toEqual(expected.sort());
    // 22 Copilot and 6 OpenRouter models and Grok 4.7 on Grok Build on every request; the six
    // pilot routes on the 12 pilot requests.
    expect(rows.filter((r) => r.source === "copilot").length).toBe(22);
    expect(rows.filter((r) => r.source === "openrouter").length).toBe(6);
    expect(rows.filter((r) => r.source === "build").length).toBe(1);
    expect(rows.filter((r) => r.source === "pilot").length).toBe(c.pilot ? 6 : 0);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["en", "key", "source", "zh"]);
  }
});

test("the per-model picker offers every model from all four sources", () => {
  const entries = zh.models(release.results, runs);
  expect(entries.length).toBe(
    Object.keys(runs.copilot.results).length +
      Object.keys(runs.openrouter.results).length +
      Object.keys(runs.build.results).length +
      Object.keys(release.results).length,
  );
  expect(entries.filter((e) => e.source === "openrouter").length).toBe(6);
  expect(entries.filter((e) => e.source === "build").length).toBe(1);
  expect(entries.filter((e) => e.source !== "pilot").every((e) => e.tasks === 143)).toBe(true);
  expect(entries.filter((e) => e.source === "pilot").every((e) => e.tasks === 12)).toBe(true);
  for (const e of entries) expect(Object.keys(zh.scores(e, release.results, runs)).length).toBe(e.tasks);
});
