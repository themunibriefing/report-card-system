// Makes the site installable as the "Canaan Schools Reports" app.
// One line in each page's <head> loads this file; it works out where the
// project root is from its own address, so the same file works for pages in
// the main folder and in admin/, teacher/ and reports/.

(function () {
  if (window.__canaanPwa) return; // safe if the line is ever added twice
  window.__canaanPwa = true;

  var script = document.currentScript;
  if (!script) return;
  var root = new URL("../", script.src); // js/pwa.js -> project root

  function add(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    document.head.appendChild(el);
  }

  add("link", { rel: "manifest", href: new URL("manifest.webmanifest", root).href });
  add("meta", { name: "theme-color", content: "#14261f" });
  add("link", { rel: "icon", type: "image/png", href: new URL("icons/favicon-48.png", root).href });
  add("link", { rel: "apple-touch-icon", href: new URL("icons/apple-touch-icon.png", root).href });
  add("meta", { name: "application-name", content: "Canaan Schools Reports" });
  add("meta", { name: "apple-mobile-web-app-capable", content: "yes" });
  add("meta", { name: "mobile-web-app-capable", content: "yes" });
  add("meta", { name: "apple-mobile-web-app-title", content: "Canaan Reports" });
  add("meta", { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register(new URL("sw.js", root).href).catch(function () {});
    });
  }
})();
