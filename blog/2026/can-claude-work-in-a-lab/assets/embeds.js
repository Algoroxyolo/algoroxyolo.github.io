(function () {
  const frames = [...document.querySelectorAll("iframe[data-autosize]")];
  const theme = () => document.documentElement.dataset.theme || "light";
  function sync(f) {
    let d; try { d = f.contentDocument; } catch { return; }
    if (!d || !d.documentElement) return;
    d.documentElement.dataset.theme = theme();
    const h = Math.max(d.documentElement.scrollHeight, d.body ? d.body.getBoundingClientRect().height : 0);
    if (h > 200) f.style.height = Math.ceil(h + 2) + "px";
  }
  frames.forEach(f => {
    f.addEventListener("load", () => {
      sync(f);
      try {
        const d = f.contentDocument;
        if ("ResizeObserver" in window && d && d.body) new ResizeObserver(() => sync(f)).observe(d.body);
      } catch {}
    });
  });
  new MutationObserver(() => frames.forEach(sync)).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
})();
