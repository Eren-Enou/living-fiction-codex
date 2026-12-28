// Runs before the page is drawn, so that it never flashes in the wrong theme.
(() => {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    let chosen = null;
    try { chosen = localStorage.getItem("theme"); } catch { /* Private browsing. */ }
    const theme = chosen === "dark" || chosen === "light" ? chosen : dark.matches ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    document.querySelector("meta[name=theme-color]").content = theme === "dark" ? "#10161a" : "#f3f6f8";
  };
  apply();
  dark.addEventListener("change", apply);
  window.applyTheme = apply;
  // The text size chosen in iOS, within what the screens can hold. Everything here is sized from the root.
  const size = () => {
    const probe = document.createElement("span");
    probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
    document.documentElement.append(probe);
    document.documentElement.style.fontSize = `${Math.min(23, Math.max(16, (parseFloat(getComputedStyle(probe).fontSize) * 16) / 17))}px`;
    probe.remove();
  };
  if (CSS.supports("-webkit-touch-callout", "none")) { size(); document.addEventListener("visibilitychange", size); }
})();
