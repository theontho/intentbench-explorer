import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

type Identity = { family?: string; country?: string } | undefined;
type ModelLabel = {
  use(logos: Record<string, string>): void;
  country(code?: string): [string, string];
  flag(m: Identity): string;
  logo(family?: string, marker?: boolean): string;
  marks(m: Identity): string;
  html(m: Identity, name: string, options?: { tag?: string; title?: string }): string;
  plain(name: string, options?: { tag?: string }): string;
  optionText(m: Identity, name: string): string;
  searchText(m: Identity, name: string): string;
};

// web/model-label.js is an inline browser script; evaluate it against a minimal window.
function load(help = false): ModelLabel {
  const source = readFileSync(new URL("../web/model-label.js", import.meta.url), "utf8");
  const window = (help ? { reportHelp: {} } : {}) as { modelLabel?: ModelLabel };
  new Function("window", source)(window);
  return window.modelLabel!;
}
const logos = {
  OpenAI: "data:image/svg+xml;base64,AAAA",
  Google: "data:image/svg+xml;base64,BBBB",
};

test("label leads with the flag, then the lab mark, then the escaped name", () => {
  const label = load();
  label.use(logos);
  const html = label.html({ family: "OpenAI", country: "US" }, "GPT-6 <Luna>", { title: "gpt-6-luna" });
  const flag = html.indexOf('class="origin"');
  const logo = html.indexOf('class="lab-logo');
  const name = html.indexOf('class="model-name"');
  expect(flag).toBeGreaterThan(-1);
  expect(flag).toBeLessThan(logo);
  expect(logo).toBeLessThan(name);
  expect(html.startsWith('<span class="model-marks">')).toBe(true);
  expect(html).toContain('aria-label="Developer country: United States"');
  expect(html).toContain('<strong class="model-name" title="gpt-6-luna">GPT-6 &lt;Luna&gt;</strong>');
});

test("logos carry the lab as alt text or an accessible name", () => {
  const label = load();
  label.use(logos);
  // Colour logos are images with alt text; single-colour marks are masks with role="img".
  expect(label.logo("Google")).toContain('<img alt="Google"');
  expect(label.logo("OpenAI")).toContain('role="img" aria-label="OpenAI"');
  expect(label.logo("OpenAI")).toContain("--mark:url(data:image/svg+xml;base64,AAAA)");
  // Chart markers stay decorative: the point itself carries the name.
  expect(label.logo("Google", true)).toBe('<span class="lab-logo" aria-hidden="true"><img alt="" src="data:image/svg+xml;base64,BBBB"></span>');
});

test("unknown labs and countries use the neutral fallback marks", () => {
  const label = load();
  label.use(logos);
  const html = label.marks({ family: "Other" });
  expect(html).toContain('aria-label="Developer country: Unknown"');
  expect(html).toContain("🌐");
  expect(html).toContain('<span class="lab-logo fallback" role="img" aria-label="Other"');
  expect(label.marks(undefined)).toContain("lab-logo fallback");
});

test("native titles only where the page has no help popover", () => {
  expect(load().flag({ country: "CN" })).toContain('title="China"');
  expect(load(true).flag({ country: "CN" })).not.toContain("title=");
});

test("prose names stay plain: no flag, no lab mark, still escaped", () => {
  const label = load();
  label.use(logos);
  expect(label.plain("DeepSeek V4.1 Flash · OpenCode Go")).toBe("DeepSeek V4.1 Flash · OpenCode Go");
  expect(label.plain("GPT-6 <Luna>", { tag: "strong" })).toBe("<strong>GPT-6 &lt;Luna&gt;</strong>");
  expect(label.plain("claude-opus-5.5", { tag: "code" })).toBe("<code>claude-opus-5.5</code>");
  for (const html of [label.plain("Grok 4.7"), label.plain("Grok 4.7", { tag: "strong" })])
    expect(html).not.toMatch(/model-marks|origin|lab-logo|🇺🇸|🇨🇳|🌐/u);
});

test("select options use the flag emoji and plain name; search matches lab and country", () => {
  const label = load();
  expect(label.optionText({ family: "DeepSeek", country: "CN" }, "DeepSeek V4.1 Flash")).toBe("🇨🇳 DeepSeek V4.1 Flash");
  expect(label.optionText(undefined, "Iceman Contributor")).toBe("🌐 Iceman Contributor");
  expect(label.searchText({ family: "Google", country: "US" }, "Gemini 4 Neon")).toBe("Gemini 4 Neon Google United States");
});

test("every built page inlines the shared label once", () => {
  for (const page of ["index", "judge32", "chinese", "politics", "methods"]) {
    let html: string;
    try {
      html = readFileSync(new URL(`../${page}.html`, import.meta.url), "utf8");
    } catch {
      continue; // Public export only.
    }
    expect(html.split("window.modelLabel = (() => {").length - 1).toBe(1);
  }
});
