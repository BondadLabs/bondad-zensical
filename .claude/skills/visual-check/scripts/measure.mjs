/*
 * Measure elements of the built site as text: position, size and chosen
 * computed styles. Use it before taking a screenshot; numbers answer most
 * layout questions (alignment, widths, padding, which rule won) for a
 * fraction of an image's tokens.
 *
 *   node .claude/skills/visual-check/scripts/measure.mjs PAGE SELECTOR... \
 *     [--width 1280] [--scheme light|dark] [--site DIR] [--props a,b,c]
 *     [--all] [--scroll SELECTOR] [--click SELECTOR]
 *
 *   SELECTOR   any CSS selector; append |::before or |::after for a
 *              pseudo-element. The first match is measured (--all: every
 *              match, up to 20).
 *   --props    computed properties to print (default: display, margin,
 *              padding, font-size, line-height, color, background-color).
 *   --scroll   scroll this element into view first (TOC tracking).
 *   --click    click this element first (drawer, tabs, annotations).
 *
 * Example:
 *   measure.mjs notes/basics/typography/ ".md-path" ".md-content__inner" \
 *     --props margin,padding,max-width
 */
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const argv = process.argv.slice(2);
const opts = {};
const positional = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith("--")) {
    const next = argv[i + 1];
    opts[argv[i].slice(2)] = next && !next.startsWith("--") ? argv[++i] : true;
  } else positional.push(argv[i]);
}
const [page = "", ...selectors] = positional;
if (!selectors.length) {
  console.error("usage: measure.mjs PAGE SELECTOR... [--width N] [--scheme light|dark] [--props a,b] [--all]");
  process.exit(2);
}
const site = resolve(opts.site || join(root, "site"));
const width = Number(opts.width || 1280);
const props = String(opts.props || "display,margin,padding,font-size,line-height,color,background-color").split(",");

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml",
  ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".xml": "application/xml" };
const server = await new Promise((done) => {
  const s = createServer(async (req, res) => {
    let file = join(site, decodeURIComponent(new URL(req.url, "http://x").pathname));
    try {
      if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
      res.end(await readFile(file));
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  s.listen(0, "127.0.0.1", () => done(s));
});

const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: opts.scheme || "light" });
  const p = await ctx.newPage();
  await p.goto(`http://127.0.0.1:${server.address().port}/${page}`, { waitUntil: "networkidle" });
  if (opts.click) { await p.click(opts.click, { force: true }); await p.waitForTimeout(400); }
  if (opts.scroll) { await p.locator(opts.scroll).first().scrollIntoViewIfNeeded(); await p.waitForTimeout(500); }
  const lines = await p.evaluate(([selectors, props, all]) => selectors.flatMap((spec) => {
    const [sel, pseudo] = spec.split("|");
    const els = [...document.querySelectorAll(sel)].slice(0, all ? 20 : 1);
    if (!els.length) return [`${spec}: no match`];
    return els.map((el, i) => {
      const r = el.getBoundingClientRect();
      const c = getComputedStyle(el, pseudo || null);
      const shown = el.offsetParent || c.position === "fixed" ? "" : " (hidden)";
      return `${spec}${all ? ` #${i}` : ""}: x=${Math.round(r.x)} y=${Math.round(r.y)} w=${Math.round(r.width)} h=${Math.round(r.height)}${shown}\n  ` +
        props.map((k) => `${k}: ${c.getPropertyValue(k)}`).join("; ");
    });
  }), [selectors, props, !!opts.all]);
  console.log(lines.join("\n"));
} finally {
  await browser.close();
  server.close();
}
