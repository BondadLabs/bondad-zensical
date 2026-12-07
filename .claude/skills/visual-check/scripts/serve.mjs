/*
 * Shared helpers for the visual-check scripts: argument parsing, a static
 * server for a built site, and the browser launch.
 */
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");

/* --name value and bare --flag (true); everything else is positional. */
export function parseArgs(argv = process.argv.slice(2)) {
  const opts = {};
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) {
      const next = argv[i + 1];
      opts[argv[i].slice(2)] = next !== undefined && !next.startsWith("--") ? argv[++i] : true;
    } else positional.push(argv[i]);
  }
  return { opts, positional };
}

const TYPES = {
  ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".xml": "application/xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

/* Serve DIR on a free port; unknown paths get the site's 404.html. */
export function serve(dir) {
  return new Promise((done) => {
    const server = createServer(async (req, res) => {
      let file = join(dir, decodeURIComponent(new URL(req.url, "http://x").pathname));
      try {
        if ((await stat(file)).isDirectory()) file = join(file, "index.html");
        res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
        res.end(await readFile(file));
      } catch {
        res.writeHead(404, { "content-type": "text/html" });
        res.end(await readFile(join(dir, "404.html")).catch(() => "not found"));
      }
    });
    server.listen(0, "127.0.0.1", () => {
      server.url = `http://127.0.0.1:${server.address().port}/`;
      done(server);
    });
  });
}

/* The system Chrome; Playwright downloads no browser. */
export const launch = () => chromium.launch({ channel: "chrome" });
