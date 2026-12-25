// Run against an exported report, like tests/cjk_ui.browser.mjs.
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT || "playwright");
const base = process.argv[2] || "http://127.0.0.1:8851/";
const pages = ["index", "judge32", "chinese", "politics", "methods"];
for (const engine of (process.env.BROWSERS || "chromium,webkit").split(",")) {
  const browser = await playwright[engine].launch();
  try {
    for (const [width, colorScheme] of [[390, "dark"], [1340, "light"]]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, hasTouch: true });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      for (const file of pages) {
        const url = new URL(`${file}.html?lang=zh`, base);
        await page.goto(url.href);
        assert.deepEqual(errors, [], file);
        assert.equal(await page.locator("html").getAttribute("lang"), "zh-Hans", file);
        assert.match(await page.title(), /\p{Script=Han}/u, file);
        assert.equal(await page.locator("#lang").innerText(), "English");
        assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll("a[href]")]
          .filter(a => !a.hasAttribute("download") && a.id !== "lang" && a.origin === location.origin &&
            /\/(index|judge32|methods|politics|chinese)\.html$/.test(a.pathname) &&
            new URL(a.href).searchParams.get("lang") !== "zh")
          .map(a => a.getAttribute("href"))), [], file);
        await page.locator(".wip-badge").tap();
        assert.match(await page.locator("#wip-note").innerText(), /连接中断/);
        await page.keyboard.press("Escape");
        assert.ok(await page.locator("#wip-note").isHidden());
        if (file === "judge32") {
          await page.locator("#profile").evaluate(select => {
            for (let el = select.parentElement; el; el = el.parentElement)
              if (el.tagName === "DETAILS") el.open = true;
          });
          await page.selectOption("#profile", { index: 1 });
          const current = new URL(page.url());
          assert.equal(current.searchParams.get("lang"), "zh");
          current.searchParams.delete("lang");
          assert.equal(await page.locator("#lang").getAttribute("href"), current.href);
        }
        if (file === "index") {
          await page.locator("#lb-toggle").click();
          await page.selectOption("#run-filter", { label: "非论文来源" });
          await page.waitForURL(/filter=live/);
          const opus = page.locator('.model-group > summary .bar-track[data-model~="opus_live"]');
          assert.equal(await opus.locator(".seg").count(), 4);
          assert.equal(await opus.locator(".paper-tick").count(), 1);
          assert.match(await opus.getAttribute("aria-label"), /论文（仅未说明的改动）: 49\.7%/);
          await page.locator('[data-rank="dd"]').click();
          assert.equal(await page.locator(".model-group > summary .paper-tick").count(), 0);
          await page.locator('[data-rank="departures"]').click();
          await page.locator('#lb-options [data-grouping="run"]').click();
          await page.waitForURL(/runs=every/);
          const runs = await page.locator("#bar-chart .bar-row").count();
          assert.ok(runs > 0);
          assert.equal(await page.locator("#bar-chart .paper-reference").count(), 0);
          assert.equal(new URL(page.url()).searchParams.get("lang"), "zh");
          await page.locator("#lang").click();
          await page.waitForURL(u => !u.searchParams.has("lang"));
          assert.equal(new URL(page.url()).searchParams.get("runs"), "every");
          assert.equal(await page.locator("#run-filter option:checked").innerText(), "Non-paper sources");
          assert.equal(await page.locator("#bar-chart .bar-row").count(), runs);
          assert.equal(await page.locator("html").getAttribute("lang"), "en");
        }
        assert.deepEqual(errors, [], file);
      }
      await page.close();
      console.log(engine, width, colorScheme, "OK");
    }
  } finally {
    await browser.close();
  }
}
