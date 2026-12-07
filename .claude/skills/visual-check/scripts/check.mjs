#!/usr/bin/env node
/*
 * Screenshots and automated checks for the built demo site (site/).
 *
 *   node check.mjs [--pages blog/,notes/] [--widths 1280,390]
 *                  [--schemes light,dark] [--out DIR] [--site PATH]
 *                  [--shots | --full | --clip SELECTOR]
 *
 * Screenshots cost far more tokens to look at than the text report, so
 * none are taken by default. --shots saves the first screen, --full the
 * whole page, --clip only the first element matching SELECTOR (e.g.
 * ".md-footer"), as <out>/<page>_<width>_<scheme>.png.
 *
 * For every page × width × scheme it:
 *   - checks JetBrains Mono is loaded (other monos make comparisons useless)
 *   - audits text contrast: 4.5:1, or 3:1 for large text (≥24px, or ≥18.66px
 *     bold), against the composited background behind it
 *   - audits touch targets: links, buttons, summaries and form controls under
 *     44×44px (inline links inside running text are exempt, as in WCAG)
 *   - checks the Zensical hooks the theme must keep (data-md-component=…)
 *   - reports console errors and uncaught exceptions
 *
 * Writes <out>/report.json and prints a summary; exits 1 if anything failed.
 * Needs `npm install` in this folder once, and Google Chrome installed
 * (Playwright drives the system Chrome, no browser download).
 */

import { chromium } from "playwright-core";
import { createServer } from "node:http";
import { readFile, mkdir, writeFile, stat } from "node:fs/promises";
import { join, extname, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, all) => {
    if (arg.startsWith("--")) {
      const next = all[i + 1];
      acc.push([arg.slice(2), next && !next.startsWith("--") ? next : true]);
    }
    return acc;
  }, [])
);

const site = resolve(args.site || join(root, "site"));
const out = resolve(args.out || join(root, ".cache", "visual-check"));
const widths = String(args.widths || "1280,1000,390").split(",").map(Number);
const schemes = String(args.schemes || "light,dark").split(",");
const pages = String(args.pages || [
  "", "blog/", "notes/", "notes/basics/typography/", "notes/components/code/",
  "about/", "404.html",
].join(",")).split(",").map((p) => p.trim());

/* Hooks Zensical's JavaScript needs on every page; see the
   zensical-upstream skill (`upstream.py hooks`) for the full list. */
const REQUIRED_HOOKS = ["container", "main", "header", "search", "skip"];

const TYPES = {
  ".html": "text/html", ".css": "text/css", ".js": "application/javascript",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".xml": "application/xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

function serve(dir) {
  return new Promise((done) => {
    const server = createServer(async (req, res) => {
      let path = decodeURIComponent(new URL(req.url, "http://x").pathname);
      let file = join(dir, path);
      try {
        if ((await stat(file)).isDirectory()) file = join(file, "index.html");
        res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
        res.end(await readFile(file));
      } catch {
        res.writeHead(404, { "content-type": "text/html" });
        res.end(await readFile(join(dir, "404.html")).catch(() => "not found"));
      }
    });
    server.listen(0, "127.0.0.1", () => done(server));
  });
}

/* Runs in the page. Returns contrast and target-size failures. */
function audit() {
  const parse = (value) => {
    let m = value.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    m = value.match(/color\(srgb ([^)]+)\)/);
    if (m) {
      const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number);
      return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1];
    }
    return null;
  };
  const over = (top, under) => {
    const a = top[3] + under[3] * (1 - top[3]);
    if (!a) return [0, 0, 0, 0];
    return [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a);
  };
  const lum = (c) => {
    const [r, g, b] = c.slice(0, 3).map((v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const background = (el) => {
    const layers = [];
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== "none" && !style.backgroundImage.startsWith("url")) {
        return { unknown: "gradient" };
      }
      const color = parse(style.backgroundColor);
      if (color && color[3] > 0) layers.push(color);
      if (color && color[3] >= 1) break;
    }
    let result = parse(getComputedStyle(document.body).backgroundColor) || [255, 255, 255, 1];
    if (result[3] < 1) result = over(result, [255, 255, 255, 1]);
    for (let i = layers.length - 1; i >= 0; i--) result = over(layers[i], result);
    return { color: result };
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0;
  };
  const describe = (el) => {
    const id = el.id ? "#" + el.id : "";
    const cls = typeof el.className === "string" && el.className.trim()
      ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    return el.tagName.toLowerCase() + id + cls;
  };

  const contrast = [];
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!text.textContent.trim()) continue;
    const el = text.parentElement;
    if (!el || seen.has(el) || !visible(el) || el.closest("svg, [aria-hidden=true], .mermaid")) continue;
    seen.add(el);
    const style = getComputedStyle(el);
    let fg = parse(style.color);
    if (!fg) continue;
    let opacity = 1;
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
    fg = [fg[0], fg[1], fg[2], fg[3] * opacity];
    /* Faded-out or off-canvas text (hidden header title, closed drawer)
       is not visible text. */
    if (fg[3] < 0.1) continue;
    const box = el.getBoundingClientRect();
    if (box.right <= 0 || box.left >= innerWidth) continue;
    const bg = background(el);
    if (bg.unknown) continue;
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    const need = large ? 3 : 4.5;
    const value = ratio(over(fg, bg.color), bg.color);
    if (value < need) {
      contrast.push({ el: describe(el), text: text.textContent.trim().slice(0, 50),
        ratio: Math.round(value * 100) / 100, need, color: style.color });
    }
  }

  const targets = [];
  const inline = (el) => {
    if (el.tagName !== "A") return false;
    if (getComputedStyle(el).display !== "inline") return false;
    return !!el.closest("p, li, td, th, dd, blockquote, figcaption, .admonition, details");
  };
  document.querySelectorAll(
    "a[href], button, summary, input:not([type=hidden]), select, textarea, label[for], [role=button], [tabindex='0']"
  ).forEach((el) => {
    if (!visible(el) || inline(el) || el.closest("[hidden], .md-header[hidden]")) return;
    const box = el.getBoundingClientRect();
    if (box.right <= 0 || box.left >= innerWidth) return;
    if (el.matches("input.md-toggle, input.md-option, .md-skip, .headerlink, [id^=__codelineno], .md-annotation__index, input[type=checkbox][disabled]")) return;
    const r = el.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) {
      targets.push({ el: describe(el), text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40),
        size: `${Math.round(r.width)}×${Math.round(r.height)}` });
    }
  });
  return { contrast, targets };
}

const server = await serve(site);
const base = `http://127.0.0.1:${server.address().port}/`;
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const report = [];
let failed = false;

for (const scheme of schemes) {
  for (const width of widths) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: scheme });
    for (const path of pages) {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await page.goto(base + path, { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      const font = await page.evaluate(() => document.fonts.check('15px "JetBrains Mono"'));
      const hooks = await page.evaluate((names) =>
        names.filter((n) => !document.querySelector(`[data-md-component=${n}]`)), REQUIRED_HOOKS);
      const { contrast, targets } = await page.evaluate(audit);
      const name = (path.replace(/\/$/, "").replace(/[\/.]/g, "-") || "home") + `_${width}_${scheme}`;
      const shot = join(out, name + ".png");
      if (args.clip) {
        const el = page.locator(String(args.clip)).first();
        if (await el.count()) await el.screenshot({ path: shot });
      } else if (args.full || args.shots) {
        await page.screenshot({ path: shot, fullPage: !!args.full });
      }
      const entry = { page: path || "/", width, scheme, font, missingHooks: hooks, errors, contrast, targets };
      report.push(entry);
      const bad = !font || hooks.length || errors.length || contrast.length;
      if (bad) failed = true;
      console.log(`${bad ? "FAIL" : (targets.length ? "warn" : " ok ")}  ${name}` +
        `${font ? "" : "  font:not-loaded"}` +
        `${hooks.length ? "  hooks-missing:" + hooks.join(",") : ""}` +
        `${errors.length ? "  errors:" + errors.length : ""}` +
        `${contrast.length ? "  contrast:" + contrast.length : ""}` +
        `${targets.length ? "  small-targets:" + targets.length : ""}`);
      await page.close();
    }
    await context.close();
  }
}

await browser.close();
server.close();
await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
const took = args.clip || args.full || args.shots;
console.log(`\n${took ? "screenshots and " : ""}report.json in ${out}`);
process.exit(failed ? 1 : 0);
