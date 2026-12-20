// Inlined into every page that names a model or run. Structured displays (tables, rankings,
// chart labels, tooltip headers, pickers, card headers) show the developer-country flag, then
// the lab mark, then the name. Prose (sentences, findings, notes, captions) uses plain() instead.
// Each page calls use(logos) once.
window.modelLabel = (() => {
  const countries = { US: ["🇺🇸", "United States"], CN: ["🇨🇳", "China"] };
  // Single-colour marks are drawn with the text colour so they stay visible in dark mode.
  const monochrome = [
    "Anthropic",
    "OpenAI",
    "xAI",
    "Xiaomi",
    "Liquid AI",
    "Moonshot Kimi",
    "Reflection",
    "Meituan",
    "Thinking Machines",
    "Recursive",
  ];
  let logos = {};
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const country = (code) => countries[code] || ["🌐", "Unknown"];
  // Pages without the report's help popover fall back to native titles.
  const hint = (text) => (window.reportHelp ? "" : ` title="${esc(text)}"`);
  function flag(m) {
    const [icon, name] = country(m?.country);
    const help = m?.country
      ? "Developer company’s home country, not the hosting region."
      : "Developer country not verified.";
    return `<span class="origin" role="img" aria-label="Developer country: ${name}" data-label="${name}" data-help="${help}"${hint(name)}>${icon}</span>`;
  }
  // marker: decorative copy for chart points, where the point itself carries the name.
  function logo(family, marker = false) {
    const lab = family || "Other",
      src = logos[lab];
    const initials =
      lab === "Other" ? "?" : lab.split(" ").map((w) => w[0]).join("").slice(0, 2);
    const help = marker
      ? 'aria-hidden="true"'
      : `data-label="${esc(lab)}" data-help="${src ? "Developer or model family" : "No verified logo available"}"${hint(lab)}`;
    const named = marker ? "" : ` role="img" aria-label="${esc(lab)}"`;
    if (!src) return `<span class="lab-logo fallback"${named} ${help}>${esc(initials)}</span>`;
    if (monochrome.includes(lab))
      return `<span class="lab-logo mono" style="--mark:url(${src})"${named} ${help}></span>`;
    return `<span class="lab-logo" ${help}><img alt="${marker ? "" : esc(lab)}" src="${src}"></span>`;
  }
  // Fixed-width slot so names line up whether or not a row has a verified logo.
  const marks = (m) => `<span class="model-marks">${flag(m)}${logo(m?.family)}</span>`;
  // m: {family, country}. name: plain text. tag: "strong" in rankings, "span" in plain tables.
  function html(m, name, { tag = "strong", title = "" } = {}) {
    const attr = title ? ` title="${esc(title)}"` : "";
    return `${marks(m)} <${tag} class="model-name"${attr}>${esc(name)}</${tag}>`;
  }
  function element(m, name, options) {
    const box = document.createElement("span");
    box.className = "model-id";
    box.innerHTML = html(m, name, options);
    return box;
  }
  // Prose names a model as plain text: no flag or lab mark. tag: optional wrapper, e.g. "strong".
  const plain = (name, { tag = "" } = {}) =>
    tag ? `<${tag}>${esc(name)}</${tag}>` : esc(name);
  // Native <select> options cannot show images: flag emoji and the plain name.
  const optionText = (m, name) => `${country(m?.country)[0]} ${name}`;
  // Text a search box should match: name, lab and country.
  const searchText = (m, name) =>
    [name, m?.family || "", country(m?.country)[1]].join(" ");
  // Static tables mark a model name with data-family and data-country.
  function decorate(root) {
    for (const el of root.querySelectorAll("[data-family]")) {
      if (el.querySelector(".model-marks")) continue;
      const m = { family: el.dataset.family, country: el.dataset.country };
      el.innerHTML = html(m, el.textContent.trim(), { tag: "span" });
    }
  }
  // The full label beside a model picker, since options show only text. m: {name, family, country}.
  function picked(box, m) {
    box.hidden = !m;
    box.innerHTML = m ? html(m, m.name, { tag: "span" }) : "";
  }
  const use = (map) => {
    logos = map || {};
  };
  return {
    use,
    country,
    flag,
    logo,
    marks,
    html,
    element,
    plain,
    optionText,
    searchText,
    decorate,
    picked,
  };
})();
