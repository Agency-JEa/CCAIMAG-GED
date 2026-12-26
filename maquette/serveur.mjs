// Sert maquette/out comme le fera l'hébergeur : toute adresse inconnue rend la page unique.
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "out");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".pdf": "application/pdf", ".woff2": "font/woff2", ".txt": "text/plain" };
const port = Number(process.env.PORT ?? 3014);
createServer((req, res) => {
  let file = path.join(out, path.normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)));
  if (!file.startsWith(out) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(out, "index.html");
  res.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
  createReadStream(file).pipe(res);
}).listen(port, "127.0.0.1", () => console.log(`Maquette : http://localhost:${port}`));
