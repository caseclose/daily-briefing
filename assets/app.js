(() => {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const toggle = document.querySelector("[data-theme-toggle]");

  function systemScheme() {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  function storedScheme() {
    try {
      const value = localStorage.getItem("color-scheme");
      return value === "light" || value === "dark" ? value : null;
    } catch {
      return null;
    }
  }

  function applyScheme(value) {
    meta.setAttribute("content", value || "light dark");
  }

  function persist(value) {
    try {
      if (value) localStorage.setItem("color-scheme", value);
      else localStorage.removeItem("color-scheme");
    } catch {
      /* Keep the in-memory theme even if storage is blocked. */
    }
  }

  if (toggle) {
    toggle.addEventListener("click", () => {
      const current = storedScheme() || systemScheme();
      const target = current === "dark" ? "light" : "dark";
      if (target === systemScheme()) {
        persist(null);
        applyScheme(null);
      } else {
        persist(target);
        applyScheme(target);
      }
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key === "color-scheme") applyScheme(storedScheme());
  });

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (!storedScheme()) applyScheme(null);
  });

  const searchInput = document.querySelector("[data-search-input]");
  const status = document.querySelector("[data-search-status]");
  const items = [...document.querySelectorAll("[data-archive-item]")];

  function filterArchive() {
    const query = (searchInput?.value || "").trim().toLowerCase();
    let visible = 0;
    for (const item of items) {
      const haystack = item.getAttribute("data-search") || "";
      const match = !query || haystack.includes(query);
      item.hidden = !match;
      if (match) visible += 1;
    }
    if (status) {
      status.hidden = !query;
      status.textContent = query ? `找到 ${visible} 篇相关晨报` : "";
    }
  }

  searchInput?.addEventListener("input", filterArchive);
  searchInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && event.isComposing) event.preventDefault();
  });

  const jump = document.querySelector("[data-date-jump]");
  jump?.addEventListener("change", () => {
    const date = jump.value;
    if (!date) return;
    const prefix = jump.getAttribute("data-prefix") || "./";
    const exists = items.some((item) => item.querySelector("time")?.dateTime === date);
    if (!exists) {
      if (status) {
        status.hidden = false;
        status.textContent = `${date} 暂无晨报`;
      }
      return;
    }
    window.location.href = `${prefix}briefings/${date}/`;
  });
})();
