// A static file server for a built site, used by page-check and drive. It maps <base> to the build
// folder and answers byte ranges, which PMTiles, Parquet and COG readers ask for.
// No dependencies.
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join, normalize, resolve, sep } from "node:path";

export const TYPES = Object.freeze({
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".geojson": "application/geo+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
  ".woff2": "font/woff2", ".pbf": "application/x-protobuf", ".pmtiles": "application/octet-stream", ".parquet": "application/octet-stream",
  ".tif": "image/tiff", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".txt": "text/plain",
});

/**
 * Normalise a base path to "/x/y/" form ("/" when empty).
 * @param {string} base
 * @returns {string}
 */
export function normaliseBase(base) {
  return ("/" + String(base ?? "/").replace(/^\/+|\/+$/g, "") + "/").replace(/\/+/g, "/");
}

/**
 * Resolve a request path to a file inside dir, or null when it is outside base or outside dir.
 * @param {string} dir absolute build folder
 * @param {string} base normalised base path
 * @param {string} pathname URL path of the request
 * @returns {string|null}
 */
export function fileFor(dir, base, pathname) {
  if (!pathname.startsWith(base)) return null;
  let rel;
  try { rel = decodeURIComponent(pathname.slice(base.length)); } catch { return null; }
  const file = normalize(join(dir, rel));
  if (file !== dir && !file.startsWith(dir.endsWith(sep) ? dir : dir + sep)) return null;
  return file;
}

/**
 * Serve dir under base on 127.0.0.1 at a free port.
 * @param {string} dirArg
 * @param {string} baseArg
 * @returns {Promise<{ origin: string, base: string, close: () => Promise<void> }>}
 */
export async function serve(dirArg, baseArg = "/") {
  const dir = resolve(dirArg);
  const base = normaliseBase(baseArg);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    let file = fileFor(dir, base, url.pathname);
    if (file === null) { res.writeHead(url.pathname.startsWith(base) ? 403 : 404).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) { res.writeHead(404).end(); return; }
    const size = statSync(file).size;
    const type = TYPES[extname(file).toLowerCase()] ?? "application/octet-stream";
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      if (start > end || start >= size) { res.writeHead(416, { "Content-Range": `bytes */${size}` }).end(); return; }
      res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1, "Accept-Ranges": "bytes" });
      createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes" });
      createReadStream(file).pipe(res);
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (server.address()).port}`;
  return { origin, base, close: () => new Promise((r) => server.close(() => r())) };
}
