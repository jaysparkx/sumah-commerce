// Applies the saved locale/theme before first paint. External file so a strict CSP (script-src 'self') allows it.
(function () {
  try {
    var html = document.documentElement;
    var locale = localStorage.getItem("sumah.locale") === "en" ? "en" : "ar";
    var theme = localStorage.getItem("sumah.theme");
    if (theme !== "dark" && theme !== "light") theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    html.lang = locale;
    html.dir = locale === "ar" ? "rtl" : "ltr";
    html.dataset.theme = theme;
  } catch (e) {
    /* storage blocked: keep the Arabic/light defaults from the markup */
  }
})();
