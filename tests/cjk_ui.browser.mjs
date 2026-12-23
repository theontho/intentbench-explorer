// Browser check: English-mode pages show no Chinese characters in UI text. Chinese characters may
// appear only inside quoted prompt or answer content (.prompt, .answer, [data-content]); the
// Chinese UI of chinese.html (?lang=zh) is not checked. Scans every text node, option, optgroup
// label and user-facing attribute (title, aria-label, placeholder, alt, data-label, data-help),
// including hidden and collapsed content, after opening the headline chart's toggles.
// Needs a static server and Playwright:
//   python3 -m http.server 8851 --directory public &
//   PLAYWRIGHT=/path/to/node_modules/playwright node tests/cjk_ui.browser.mjs http://127.0.0.1:8851/
// Prints a JSON report and exits non-zero on any Chinese UI text or page error.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require(process.env.PLAYWRIGHT || "playwright");
const base = process.argv[2] || "http://127.0.0.1:8851/";
const browsers = (process.env.BROWSERS || "chromium,webkit").split(",");
const pages = ["index.html", "judge32.html", "chinese.html", "politics.html", "methods.html"];
// Controls that reveal more UI text when pressed (all rows, all versions, every prompt type).
const reveal = ["#gap-all", "#gap-versions", "#gap-type button"];

const scan = () => {
  const cjk = /[\u2e80-\u2fff\u3000-\u30ff\u3100-\u312f\u3190-\u31ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff00-\uffef]/u;
  const content = ".prompt, .answer, [data-content], #lang[lang='zh-Hans']";
  const skip = "script, style, audio, noscript";
  const where = (el) => `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} in #${el.closest("[id]")?.id ?? "?"}`;
  const found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || el.closest(skip) || el.closest(content)) continue;
    if (cjk.test(n.textContent)) found.push(`${where(el)}: ${n.textContent.trim().slice(0, 60)}`);
  }
  const attrs = ["title", "aria-label", "placeholder", "alt", "label", "data-label", "data-help"];
  for (const el of document.querySelectorAll("*")) {
    if (el.closest(skip) || el.closest(content)) continue;
    for (const a of attrs) {
      const v = el.getAttribute(a);
      if (v && cjk.test(v)) found.push(`${where(el)} [${a}]: ${v.slice(0, 60)}`);
    }
  }
  if (cjk.test(document.title)) found.push(`title: ${document.title}`);
  return found;
};

const report = [];
let failed = 0;
for (const name of browsers) {
  const browser = await { chromium, webkit }[name].launch();
  const page = await browser.newPage({ viewport: { width: 1340, height: 900 } });
  for (const file of pages) {
    const errors = [];
    const onError = (e) => errors.push(e.message);
    page.on("pageerror", onError);
    await page.goto(base + file, { waitUntil: "load" });
    await page.waitForTimeout(500);
    const found = new Set(await page.evaluate(scan));
    for (const selector of reveal)
      for (const button of await page.$$(selector)) {
        await button.click().catch(() => {});
        for (const text of await page.evaluate(scan)) found.add(text);
      }
    page.off("pageerror", onError);
    failed += found.size + errors.length;
    report.push({ browser: name, file, cjk: [...found], errors });
  }
  await browser.close();
}
console.log(JSON.stringify(report, null, 1));
if (failed) {
  console.error(`${failed} Chinese UI strings or page errors in English mode`);
  process.exit(1);
}
