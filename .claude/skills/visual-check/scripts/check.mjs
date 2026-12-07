#!/usr/bin/env node
/*
 * Automated checks, and optional screenshots and pixel diffs, for the built
 * demo site (site/).
 *
 *   node check.mjs [--pages blog/,notes/] [--widths 1280,390]
 *                  [--schemes light,dark] [--out DIR] [--site PATH]
 *                  [--shots | --full | --clip SELECTOR]
 *                  [--diff [REF] | --base DIR] [--verbose]
 *
 * For every page × width × scheme it:
 *   - checks JetBrains Mono is loaded (other monos make comparisons useless)
 *   - audits text contrast: 4.5:1, or 3:1 for large text (≥24px, or ≥18.66px
 *     bold), against the composited background behind it
 *   - audits touch targets: links, buttons, summaries and form controls under
 *     44×44px (inline links in running text are exempt, as in WCAG, and so
 *     are .md-nav__link rows, 32px by decision, and stretched links whose
 *     ::after overlay covers a larger box)
 *   - checks the Zensical hooks the theme must keep (data-md-component=…)
 *   - reports console errors and uncaught exceptions
 *
 * Output is quiet: failing runs, then one totals line. --verbose prints
 * every run and lists each contrast failure and small target. Everything
 * is also in <out>/report.json. Exits 1 if anything failed.
 *
 * Screenshots cost far more tokens to look at than text, so none are taken
 * by default. --shots saves the first screen, --full the whole page, --clip
 * only the first element matching SELECTOR, as <out>/<page>_<width>_<scheme>.png.
 *
 * --diff [REF] builds REF (default HEAD, so: your uncommitted changes) into
 * .tool-cache/baseline/<sha>/ (once per commit), screenshots both sites with
 * animations off and prints, per run that changed, the changed-pixel
 * percentage and bounding box. --base DIR compares against any built site
 * instead. Changed runs get <out>/<name>.diff.png: the changed box, before
 * on top, after below. Add --full to compare whole pages.
 *
 * Needs `npm install` in this folder once, and Google Chrome installed.
 */

import { mkdir, writeFile, stat, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { execSync } from "node:child_process";
import { root, parseArgs, serve, launch } from "./serve.mjs";

const { opts: args } = parseArgs();

const site = resolve(args.site || join(root, "site"));
const out = resolve(args.out || join(root, ".tool-cache", "visual-check"));
const widths = String(args.widths || "1280,1000,390").split(",").map(Number);
const schemes = String(args.schemes || "light,dark").split(",");
const pages = String(args.pages || [
  "", "blog/", "notes/", "notes/basics/typography/", "notes/components/code/",
  "about/", "404.html",
].join(",")).split(",").map((p) => p.trim());

/* Hooks Zensical's JavaScript needs on every page; see the
   zensical-upstream skill (`upstream.py hooks`) for the full list. */
const REQUIRED_HOOKS = ["container", "main", "header", "search", "skip"];

/* Build REF of this repo into .tool-cache/baseline/<sha>/site, once. */
async function baseline(ref) {
  const sha = execSync(`git rev-parse --short ${ref}`, { cwd: root }).toString().trim();
  const dir = join(root, ".tool-cache", "baseline", sha);
  const built = join(dir, "site");
  if (await stat(join(built, "index.html")).catch(() => null)) return { sha, built };
  console.log(`building ${ref} (${sha}) into ${dir} …`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  execSync(`git archive ${sha} | tar -x -C "${dir}"`, { cwd: root, shell: "/bin/sh" });
  execSync("uv run --quiet zensical build --clean", { cwd: dir, stdio: ["ignore", "ignore", "inherit"] });
  return { sha, built };
}

/* Runs in the page: compares two PNGs (data URLs) and returns the share
   of changed pixels, their bounding box, and a before/after crop. */
async function compare([a, b]) {
  const load = (src) => new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = src;
  });
  const [before, after] = await Promise.all([load(a), load(b)]);
  const w = Math.max(before.width, after.width), h = Math.max(before.height, after.height);
  const pixels = (img) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, w, h).data;
  };
  const p = pixels(before), q = pixels(after);
  let changed = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      /* Ignore anti-aliasing noise. */
      if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) + Math.abs(p[i + 3] - q[i + 3]) > 24) {
        changed++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  const result = { percent: Math.round((changed / (w * h)) * 10000) / 100, size: [before.width, before.height, after.width, after.height] };
  if (!changed) return result;
  result.box = [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
  /* Crop with a margin, before above after, separated by a red line. */
  const m = 16;
  const cx = Math.max(0, x0 - m), cy = Math.max(0, y0 - m);
  const cw = Math.min(w, x1 + m) - cx, ch = Math.min(h, y1 + m) - cy;
  const c = new OffscreenCanvas(cw, ch * 2 + 4);
  const g = c.getContext("2d");
  g.fillStyle = "red";
  g.fillRect(0, 0, cw, ch * 2 + 4);
  g.drawImage(before, cx, cy, cw, ch, 0, 0, cw, ch);
  g.drawImage(after, cx, cy, cw, ch, 0, ch + 4, cw, ch);
  const blob = await c.convertToBlob({ type: "image/png" });
  result.png = await new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.readAsDataURL(blob);
  });
  return result;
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
    return !!el.closest("p, li, td, th, dd, blockquote, figcaption, .admonition, details, .md-copyright");
  };
  document.querySelectorAll(
    "a[href], button, summary, input:not([type=hidden]), select, textarea, label[for], [role=button], [tabindex='0']"
  ).forEach((el) => {
    if (!visible(el) || inline(el) || el.closest("[hidden], .md-header[hidden]")) return;
    const box = el.getBoundingClientRect();
    if (box.right <= 0 || box.left >= innerWidth) return;
    if (el.matches("input.md-toggle, input.md-option, .md-skip, .headerlink, [id^=__codelineno], .md-annotation__index, input[type=checkbox][disabled]")) return;
    /* Section nav, "On this page" and the drawer keep 32px rows by
       decision (AGENTS.md, Standards). */
    if (el.matches(".md-nav__link")) return;
    /* A stretched link: its ::after overlay (e.g. a whole blog row) is the
       target, not the text box. */
    const after = getComputedStyle(el, "::after");
    if (after.content !== "none" && after.position === "absolute" && after.inset === "0px") return;
    const r = el.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) {
      targets.push({ el: describe(el), text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40),
        size: `${Math.round(r.width)}×${Math.round(r.height)}` });
    }
  });
  return { contrast, targets };
}

const server = await serve(site);
let baseServer = null;
let baseLabel = "";
if (args.diff || args.base) {
  const b = args.base ? { built: resolve(String(args.base)), sha: String(args.base) }
    : await baseline(args.diff === true ? "HEAD" : String(args.diff));
  baseServer = await serve(b.built);
  baseLabel = b.sha;
}
await mkdir(out, { recursive: true });
const browser = await launch();
const report = [];
let failed = false;
let warned = 0;
let changedRuns = 0;
const verbose = !!args.verbose;

const settle = async (page, url) => {
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
};
const shoot = (page) => page.screenshot({ fullPage: !!args.full, animations: "disabled", caret: "hide" });

for (const scheme of schemes) {
  for (const width of widths) {
    const context = await browser.newContext({
      viewport: { width, height: 900 }, colorScheme: scheme,
      reducedMotion: baseServer ? "reduce" : "no-preference",
    });
    for (const path of pages) {
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      await settle(page, server.url + path);
      const font = await page.evaluate(() => document.fonts.check('15px "JetBrains Mono"'));
      const hooks = await page.evaluate((names) =>
        names.filter((n) => !document.querySelector(`[data-md-component=${n}]`)), REQUIRED_HOOKS);
      const { contrast, targets } = await page.evaluate(audit);
      const name = (path.replace(/\/$/, "").replace(/[\/.]/g, "-") || "home") + `_${width}_${scheme}`;
      const shot = join(out, name + ".png");
      if (args.clip) {
        const el = page.locator(String(args.clip)).first();
        if (await el.count()) await el.screenshot({ path: shot, animations: "disabled" });
      } else if (args.full || args.shots) {
        await page.screenshot({ path: shot, fullPage: !!args.full });
      }

      let diff = null;
      if (baseServer) {
        const after = await shoot(page);
        const other = await context.newPage();
        await settle(other, baseServer.url + path);
        const before = await shoot(other);
        await other.close();
        diff = await page.evaluate(compare, [
          "data:image/png;base64," + before.toString("base64"),
          "data:image/png;base64," + after.toString("base64"),
        ]);
        if (diff.png) {
          await writeFile(join(out, name + ".diff.png"), Buffer.from(diff.png.split(",")[1], "base64"));
          delete diff.png;
        }
      }

      const entry = { page: path || "/", width, scheme, font, missingHooks: hooks, errors, contrast, targets, diff };
      report.push(entry);
      const bad = !font || hooks.length || errors.length || contrast.length;
      if (bad) failed = true;
      if (targets.length) warned++;
      const status = bad ? "FAIL" : (targets.length ? "warn" : " ok ");
      if (bad || verbose) {
        console.log(`${status}  ${name}` +
          `${font ? "" : "  font:not-loaded"}` +
          `${hooks.length ? "  hooks-missing:" + hooks.join(",") : ""}` +
          `${errors.length ? "  errors:" + errors.length : ""}` +
          `${contrast.length ? "  contrast:" + contrast.length : ""}` +
          `${targets.length ? "  small-targets:" + targets.length : ""}`);
        const limit = verbose ? Infinity : 3;
        for (const e of errors.slice(0, limit)) console.log(`      error: ${e.slice(0, 160)}`);
        for (const c of contrast.slice(0, limit)) console.log(`      contrast ${c.ratio}/${c.need}  ${c.el}  "${c.text}"`);
        if (verbose) for (const t of targets) console.log(`      target ${t.size}  ${t.el}  "${t.text}"`);
      }
      if (diff && diff.box) {
        changedRuns++;
        const [bw, bh, aw, ah] = diff.size;
        const resized = bw !== aw || bh !== ah ? `  size ${bw}×${bh}→${aw}×${ah}` : "";
        console.log(`diff  ${name}  ${diff.percent}% changed  box x=${diff.box[0]} y=${diff.box[1]} w=${diff.box[2]} h=${diff.box[3]}${resized}`);
      }
      await page.close();
    }
    await context.close();
  }
}

await browser.close();
server.close();
baseServer?.close();
await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
const fails = report.filter((r) => !r.font || r.missingHooks.length || r.errors.length || r.contrast.length).length;
console.log(`${report.length} runs: ${fails} failed, ${warned} with warnings` +
  (baseServer ? `, ${changedRuns} changed against ${baseLabel}` : ""));
const files = [args.clip || args.full || args.shots ? "screenshots" : "", changedRuns ? "*.diff.png" : "", "report.json"].filter(Boolean);
console.log(`${files.join(", ")} in ${out}`);
process.exit(failed ? 1 : 0);
