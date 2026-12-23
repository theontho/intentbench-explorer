// Run before page scripts read option labels, decorate model names or bind sorting.
window.reportLocale = (() => {
  const zh = new URLSearchParams(location.search).get("lang") === "zh";
  const tr = (en, cn) => zh ? cn : en;
  const picker = document.getElementById("section-picker");
  const language = document.createElement("a");
  language.id = "lang";
  language.lang = tr("zh-Hans", "en");
  language.hreflang = language.lang;
  language.textContent = tr("简体中文", "English");
  const actions = document.querySelector(".report-actions");
  if (actions) actions.prepend(language);
  else picker.before(language);

  function syncLink() {
    const url = new URL(location.href);
    if (zh) url.searchParams.delete("lang");
    else url.searchParams.set("lang", "zh");
    language.href = url.href;
  }
  syncLink();
  window.addEventListener("hashchange", syncLink);
  window.addEventListener("popstate", syncLink);
  // Filter changes use replaceState, which does not fire popstate.
  for (const event of ["focus", "pointerdown", "click", "contextmenu"])
    language.addEventListener(event, syncLink);

  if (zh) {
    document.documentElement.lang = "zh-Hans";
    for (const template of document.querySelectorAll("template[data-zh-content]"))
      template.parentElement.replaceChildren(template.content);
    for (const el of document.querySelectorAll("[data-zh]"))
      el.textContent = el.dataset.zh;
    for (const attr of ["aria-label", "aria-description", "title", "placeholder", "label", "alt", "content", "data-help", "data-label"])
      for (const el of document.querySelectorAll(`[data-zh-${attr}]`))
        el.setAttribute(attr, el.getAttribute(`data-zh-${attr}`));

    const text = (selector, value) => {
      const element = document.querySelector(selector);
      if (element) element.textContent = value;
    };
    text(".hero-title h1", "“我比你更懂”");
    text(".tabs .path-link[href$='#explore']", "模型浏览");
    text(".tabs .path-link[href$='#differences']", "复现实验");
    text(".tabs .judge-link", "新评审");
    text(".tabs .zh-link span", "中英文对比");
    text(".tabs .zh-link abbr", "中英对比");
    text(".tabs .pol-link span", "政治与中文");
    text(".tabs .pol-link abbr", "政治与中文");
    text(".tabs .methods-link", "研究方法");
    text("#theme [value=auto]", "跟随系统");
    text("#theme [value=light]", "浅色");
    text("#theme [value=dark]", "深色");
    text("#section-picker option[value='']", "跳转到…");
    picker.setAttribute("aria-label", "跳转到章节");
    for (const [selector, label] of [
      [".tabs", "报告章节"], [".zh-link", "中英文对比"], [".pol-link", "政治与中文"],
      [".report-mark", "摇动手指并播放提示音"], ["#theme", "配色方案"],
      [".github-link", "在 GitHub 上查看源代码"],
    ]) {
      const el = document.querySelector(selector);
      if (!el) continue;
      el.setAttribute("aria-label", label);
      if (el.title) el.title = label;
    }
    for (const link of document.querySelectorAll("a[href]:not([download])")) {
      const href = link.getAttribute("href");
      if (!/^(?:index|report|judge32|politics|chinese|methods)\.html(?:[?#]|$)/.test(href)) continue;
      const target = new URL(link.href);
      target.searchParams.set("lang", "zh");
      link.href = target.href;
    }
  }
  return { zh, tr, syncLink };
})();
