import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Pair = { en: string; zh: string };
type Copilot = { design: { models: string[] }; results: Record<string, Record<string, Pair>> };
type Pilot = Record<string, Record<string, Pair>>;
type Row = Pair & { key: string; source: "copilot" | "pilot" };
type ZhRows = {
  forRequest(id: string, pilot: Pilot, copilot: Copilot): Row[];
  models(pilot: Pilot, copilot: Copilot): { key: string; source: string; tasks: number }[];
  scores(entry: { key: string; source: string }, pilot: Pilot, copilot: Copilot): Record<string, Pair>;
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
const copilot = embedded("copilot-data") as Copilot;

test("every request lists every model that has a label for it, from both sources", () => {
  expect(release.cases.length).toBe(143);
  for (const c of release.cases) {
    const rows = zh.forRequest(c.id, release.results, copilot);
    const expected = [
      ...Object.keys(copilot.results).filter((slug) => copilot.results[slug]![c.id]),
      ...Object.keys(release.results).filter((name) => release.results[name]![c.id]),
    ];
    expect(rows.map((r) => r.key).sort()).toEqual(expected.sort());
    // 22 Copilot models on every request; the six pilot routes on the 12 pilot requests.
    expect(rows.filter((r) => r.source === "copilot").length).toBe(22);
    expect(rows.filter((r) => r.source === "pilot").length).toBe(c.pilot ? 6 : 0);
    for (const r of rows) expect(Object.keys(r).sort()).toEqual(["en", "key", "source", "zh"]);
  }
});

test("the per-model picker offers every model from both sources", () => {
  const entries = zh.models(release.results, copilot);
  expect(entries.length).toBe(Object.keys(copilot.results).length + Object.keys(release.results).length);
  expect(entries.filter((e) => e.source === "copilot").every((e) => e.tasks === 143)).toBe(true);
  expect(entries.filter((e) => e.source === "pilot").every((e) => e.tasks === 12)).toBe(true);
  for (const e of entries) expect(Object.keys(zh.scores(e, release.results, copilot)).length).toBe(e.tasks);
});
