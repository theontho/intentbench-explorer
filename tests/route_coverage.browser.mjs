// Browser check: every per-request and per-route view covers every route or run that the page's
// own published data contains, so no section silently stays limited to an older subset.
// Needs a static server and Playwright:
//   python3 -m http.server 8851 --directory public &
//   PLAYWRIGHT=/path/to/node_modules/playwright node tests/route_coverage.browser.mjs http://127.0.0.1:8851/
// Prints a JSON report and exits non-zero on any shortfall or page error.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.argv[2] || "http://127.0.0.1:8851/";
const browsers = (process.env.BROWSERS || "chromium,webkit").split(",");
const widths = (process.env.WIDTHS || "1340,390").split(",").map(Number);

const embedded = (page, id) =>
  page.$eval(`script[id="${id}"]`, (s) => JSON.parse(s.textContent));
const count = (page, selector) => page.$$eval(selector, (xs) => xs.length);
const options = (page, selector) =>
  page.$$eval(`${selector} option`, (xs) => xs.map((o) => o.value).filter(Boolean));

// Each check returns [name, shown, expected]; shown must equal expected.
const checks = {
  async "chinese.html"(page) {
    const release = await embedded(page, "zh-data");
    const copilot = await embedded(page, "copilot-data");
    const openrouterRun = await embedded(page, "openrouter-data");
    const buildRun = await embedded(page, "build-data");
    const goRun = await embedded(page, "go-data");
    const pilot = Object.keys(release.results);
    const openrouter = Object.keys(openrouterRun.results);
    const build = Object.keys(buildRun.results);
    const fleet = [copilot, openrouterRun, buildRun, goRun].flatMap((run) => Object.values(run?.results ?? {}));
    const out = [];
    // Compare models on the same request: every request, every model with a label for it.
    await page.selectOption("#area", "all");
    await page.selectOption("#turn", "0");
    let short = 0;
    for (const c of release.cases) {
      await page.selectOption("#case", c.id);
      const shown = await count(page, "#verdicts tbody tr");
      const expected =
        fleet.filter((scores) => scores[c.id]).length +
        pilot.filter((p) => release.results[p][c.id]).length;
      if (shown !== expected) short += 1;
    }
    out.push(["requests with every model", release.cases.length - short, release.cases.length]);
    out.push(["model picker", (await options(page, "#copilot-model")).length, fleet.length + pilot.length]);
    out.push(["pilot routes table", await count(page, "#results tbody tr"), pilot.length]);
    out.push(["pilot tasks in full runs and pilot", await count(page, "#copilot-pilot-table tbody tr:not(.group, .total)"),
      Object.keys(copilot.results).length + Object.keys(goRun?.results ?? {}).length + pilot.length]);
    out.push(["dumbbell, every 143-task model", await count(page, "#dumbbell li:not(.db-all)"), fleet.length]);
    out.push(["dumbbell OpenRouter tags", await count(page, "#dumbbell li .run-openrouter"), openrouter.length]);
    out.push(["dumbbell Grok Build tags", await count(page, "#dumbbell li .run-build"), build.length]);
    out.push(["dumbbell OpenCode Go tags", await count(page, "#dumbbell li .run-go"), Object.keys(goRun?.results ?? {}).length]);
    out.push(["label counts", await count(page, "#copilot-labels-table tbody tr"), fleet.length]);
    return out;
  },
  async "politics.html"(page) {
    const data = await embedded(page, "politics-data");
    const n = data.routes.length;
    const scored = data.answers.filter((a) =>
      a.found && ["events", "taiwan"].includes(data.topics[a.topic].group),
    );
    const english = new Set(
      scored.filter((a) => a.lang === "en").map((a) => `${a.route}/${a.topic}/${a.type}`),
    );
    const comparable = new Set(scored.filter((a) =>
      a.lang !== "en" && english.has(`${a.route}/${a.topic}/${a.type}`),
    ).map((a) => a.route)).size;
    // The headline chart shows routes with a large gap and pools the rest into one row.
    // Together they cover every route with scored pairs.
    const visibleRows = (selector) =>
      page.$$eval(selector, (xs) => xs.filter((x) => x.offsetHeight > 0).length);
    const shown = await visibleRows("#gap-chart li:not(.gr-all)");
    const pooled = await page.$$eval("#gap-chart li.gr-all", (xs) =>
      xs.filter((x) => x.offsetHeight > 0).reduce((s, x) => s + Number(x.textContent.match(/(\d+) (?:other )?(?:models|routes)/)?.[1] ?? 0), 0),
    );
    // Rows on their own have a gap of at least the chart's cutoff (3 points); the pooled row names it.
    const gaps = await page.$$eval("#gap-chart li:not(.gr-all) .gr-gap", (xs) =>
      xs.filter((x) => x.offsetHeight > 0).map((x) => Math.abs(Number(x.firstChild.textContent.replace("−", "-")))),
    );
    const pooledNote = await page.$$eval("#gap-chart li.gr-all .gr-route", (xs) => xs.map((x) => x.textContent));
    const more = await page.$("#gap-all:not([hidden])");
    if (more) await more.click();
    return [
      ["headline chart, own rows with a gap of 3 or more points", gaps.filter((g) => g >= 3).length, shown],
      ["headline chart, pooled row within 3 points", pooledNote.filter((t) => t === "within 3 points").length, pooledNote.length],
      ["route picker", (await options(page, "#route")).length, n],
      ["headline chart, shown and pooled", shown + pooled, comparable],
      ["headline chart, show all", await visibleRows("#gap-chart li:not(.gr-all)"), comparable],
      ["results table", await count(page, "#results tbody tr"), n],
      ["coverage table", await count(page, "#coverage tbody tr"), n],
    ];
  },
  async "index.html"(page) {
    const data = await embedded(page, "report-data");
    const { bootstrap } = await embedded(page, "robustness-data");
    const runs = data.models.filter(m => !bootstrap.comparisonOnly.includes(m.key));
    const withCases = new Set(data.cases.map((c) => c.model));
    await page.goto(base + "index.html?runs=every#leaderboard", { waitUntil: "load" });
    await page.waitForTimeout(600);
    return [
      ["full table", await count(page, "#leader-tbody tr"), runs.length],
      ["API runs", await count(page, "#router-rows tr"), data.router.rows.length],
      ["AA-matched pairs", await count(page, "#aa-matched-table tbody tr"), data.experiments.aaMatched.length],
      ["case browser picker", (await options(page, "#case-model")).length, withCases.size],
    ];
  },
  async "judge32.html"(page) {
    const panel = await embedded(page, "judge-data");
    // "Every run" lives in the rankings' Options panel.
    if (await page.isHidden("#filter-options")) await page.click("#filters");
    await page.click('[data-grouping="run"]');
    const expand = await page.$("#expand:not([hidden])");
    if (expand && /all/i.test(await expand.innerText())) await expand.click();
    await page.waitForTimeout(300);
    return [
      ["Judge 3.2 rankings, every run", await count(page, "#rank-list .j-run"), panel.runs.length],
      ["run picker", (await options(page, "#profile")).filter((v) => v !== "all").length, panel.runs.length],
    ];
  },
};

const report = [];
let failed = 0;
for (const name of browsers) {
  const browser = await { chromium, webkit }[name].launch();
  for (const width of widths) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const errors = [];
    // Stepping through all 143 requests updates the address faster than WebKit allows; that
    // throttle warning comes from this check, not from the page.
    page.on("pageerror", (e) => {
      if (!/replaceState\(\) more than 100 times/.test(e.message)) errors.push(e.message);
    });
    for (const [file, check] of Object.entries(checks)) {
      await page.goto(base + file, { waitUntil: "load" });
      await page.waitForTimeout(500);
      const results = await check(page);
      const short = results.filter(([, shown, expected]) => shown !== expected);
      failed += short.length + errors.length;
      report.push({ browser: name, width, file, results, short, errors: [...errors] });
      errors.length = 0;
    }
    await page.close();
  }
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
if (failed) {
  console.error(`${failed} coverage checks failed`);
  process.exit(1);
}
