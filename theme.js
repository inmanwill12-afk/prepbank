// Match the theme the student picked in PrepBank settings
try { const a = JSON.parse(localStorage.getItem("pb-appearance") || "{}"); if (a.theme && a.theme !== "system") document.documentElement.dataset.theme = a.theme; if (a.accent) document.documentElement.dataset.accent = a.accent; } catch (e) {}
