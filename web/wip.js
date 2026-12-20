// "WIP" badge beside every page title (web/wip.html). The note opens in the page flow under the
// title, so it never covers content. Click toggles it; keyboard focus opens it; Esc closes it.
(() => {
  const badge = document.querySelector(".wip-badge");
  const note = badge && document.getElementById(badge.getAttribute("aria-controls"));
  if (!note) return;
  let quiet = false;
  const show = (open) => {
    badge.setAttribute("aria-expanded", String(open));
    note.hidden = !open;
  };
  badge.addEventListener("click", () => show(note.hidden));
  badge.addEventListener("focus", () => {
    if (!quiet && badge.matches(":focus-visible")) show(true);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || note.hidden) return;
    const inside = badge.contains(document.activeElement) || note.contains(document.activeElement);
    show(false);
    if (inside) {
      quiet = true;
      badge.focus();
      quiet = false;
    }
  });
  // Moving keyboard focus elsewhere closes it, the same way it opened.
  document.addEventListener("focusin", (e) => {
    if (!note.hidden && e.target !== badge && !note.contains(e.target)) show(false);
  });
})();
