// Мини статический сервер для локальной проверки MirozForms.
// Запуск: node server.js  →  http://127.0.0.1:8080
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const PORT = 8080;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json; charset=utf-8"
};

http
  .createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent(req.url.split("?")[0]);
    } catch (error) {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("400: некорректный адрес");
      return;
    }

    let rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");

    // Адреса конкретных тестов: /test.html/<id> (и /test.html/<id>/...).
    // Сам файл один — test.html, а id из адреса читает scripts/test.js.
    if (rel === "test.html" || rel.startsWith("test.html/")) {
      rel = "test.html";
    }

    const file = path.resolve(ROOT, rel);

    // Не выходим за пределы корня.
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("404: " + rel);
        return;
      }
      res.writeHead(200, {
        "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-cache"
      });
      res.end(data);
    });
  })
  .listen(PORT, "127.0.0.1", () => {
    console.log("MirozForms: http://127.0.0.1:" + PORT);
  });
