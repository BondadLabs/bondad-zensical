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
import { join, resolve } from "node:path";
import { root, parseArgs, serve, launch } from "./serve.mjs";

const { opts, positional } = parseArgs();
const [page = "", ...selectors] = positional;
if (!selectors.length) {
  console.error("usage: measure.mjs PAGE SELECTOR... [--width N] [--scheme light|dark] [--props a,b] [--all]");
  process.exit(2);
}
const site = resolve(opts.site || join(root, "site"));
const width = Number(opts.width || 1280);
const props = String(opts.props || "display,margin,padding,font-size,line-height,color,background-color").split(",");

const server = await serve(site);

const browser = await launch();
try {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: opts.scheme || "light" });
  const p = await ctx.newPage();
  await p.goto(server.url + page, { waitUntil: "networkidle" });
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
