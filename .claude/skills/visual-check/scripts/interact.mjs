/*
 * Drive one page of the built site through a list of steps and print what
 * happened as text: for behaviour (theme switch, drawer, search, tabs,
 * annotations, instant navigation) without screenshots.
 *
 *   node .claude/skills/visual-check/scripts/interact.mjs PAGE STEP... \
 *     [--width 1280] [--scheme light|dark] [--site DIR] [--out DIR]
 *
 * Steps run in order; each prints one line. A failed expect prints FAIL
 * and the script exits 1 at the end. Selectors pierce open shadow roots
 * (the search dialog), as Playwright locators do.
 *
 *   click:SEL           click the first match (forced: no actionability wait)
 *   press:KEY           keyboard press, e.g. press:Meta+k, press:Escape
 *   type:SEL|TEXT       fill a field
 *   goto:PATH           navigate (full load) to another page of the site
 *   wait:MS             pause
 *   text:SEL            print the first match's innerText (trimmed, 200 chars)
 *   count:SEL           print how many elements match
 *   attr:SEL@NAME       print an attribute
 *   style:SEL@PROP      print a computed style property
 *   eval:JS             print the value of a JS expression in the page
 *   expect:SEL          FAIL unless the first match exists and is visible
 *   expect-not:SEL      FAIL if a match is visible
 *   expect:SEL@NAME=V   FAIL unless the attribute equals V
 *   shot:SEL            screenshot the first match to <out>/interact-N.png
 *
 * Example: the footer scheme switch, then instant navigation keeping it
 *   interact.mjs notes/ "click:[data-bondad-scheme=dark]" \
 *     "attr:body@data-md-color-media" "eval:__md_get('__palette').index" \
 *     "click:.md-tabs__link >> nth=1" wait:500 "eval:location.pathname"
 */
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { root, parseArgs, serve, launch } from "./serve.mjs";

const { opts, positional } = parseArgs();
const [path = "", ...steps] = positional;
if (!steps.length) {
  console.error("usage: interact.mjs PAGE STEP... (see the header of this file)");
  process.exit(2);
}
const site = resolve(opts.site || join(root, "site"));
const out = resolve(opts.out || join(root, ".tool-cache", "visual-check"));
const server = await serve(site);
const browser = await launch();
let failed = 0;
let shots = 0;

/* "SEL@NAME=V" → [SEL, NAME, V]; the last @ splits, so selectors with
   attribute brackets still work. */
const split = (arg) => {
  const at = arg.lastIndexOf("@");
  if (at < 0) return [arg];
  const [name, ...value] = arg.slice(at + 1).split("=");
  return [arg.slice(0, at), name, value.length ? value.join("=") : undefined];
};

try {
  const ctx = await browser.newContext({
    viewport: { width: Number(opts.width || 1280), height: 900 },
    colorScheme: opts.scheme || "light",
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.url + path, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);

  for (const step of steps) {
    const colon = step.indexOf(":");
    const verb = step.slice(0, colon);
    const arg = step.slice(colon + 1);
    const first = (sel) => page.locator(sel).first();
    let line;
    try {
      switch (verb) {
        case "click":
          await first(arg).click({ force: true, timeout: 3000 });
          await page.waitForTimeout(250);
          line = "clicked";
          break;
        case "press":
          await page.keyboard.press(arg);
          await page.waitForTimeout(250);
          line = "pressed";
          break;
        case "type": {
          const bar = arg.lastIndexOf("|");
          await first(arg.slice(0, bar)).fill(arg.slice(bar + 1), { timeout: 3000 });
          await page.waitForTimeout(400);
          line = "typed";
          break;
        }
        case "goto":
          await page.goto(server.url + arg, { waitUntil: "load" });
          line = "loaded " + new URL(page.url()).pathname;
          break;
        case "wait":
          await page.waitForTimeout(Number(arg));
          line = "waited";
          break;
        case "text":
          line = JSON.stringify((await first(arg).innerText({ timeout: 3000 })).trim().replace(/\s+/g, " ").slice(0, 200));
          break;
        case "count":
          line = String(await page.locator(arg).count());
          break;
        case "attr": {
          const [sel, name] = split(arg);
          line = JSON.stringify(await first(sel).getAttribute(name, { timeout: 3000 }));
          break;
        }
        case "style": {
          const [sel, prop] = split(arg);
          line = await first(sel).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop, { timeout: 3000 });
          break;
        }
        case "eval":
          line = JSON.stringify(await page.evaluate(arg));
          break;
        case "expect":
        case "expect-not": {
          const [sel, name, want] = split(arg);
          const target = name ? sel : arg;
          const el = first(target);
          const shown = (await el.count()) > 0 && (await el.isVisible());
          let ok;
          if (verb === "expect-not") ok = !shown;
          else if (name && want !== undefined) {
            const got = (await el.count()) ? await el.getAttribute(name) : null;
            ok = got === want;
            line = `${name}=${JSON.stringify(got)}`;
          } else ok = shown;
          line = `${ok ? "ok" : "FAIL"}${line ? " " + line : shown ? " visible" : " not visible"}`;
          if (!ok) failed++;
          break;
        }
        case "shot": {
          await mkdir(out, { recursive: true });
          const file = join(out, `interact-${++shots}.png`);
          await first(arg).screenshot({ path: file, timeout: 3000 });
          line = file;
          break;
        }
        default:
          line = `unknown step "${verb}"`;
          failed++;
      }
    } catch (e) {
      line = "FAIL " + e.message.split("\n")[0];
      failed++;
    }
    console.log(`${step}  →  ${line}`);
  }
  if (errors.length) {
    console.log(`page errors: ${errors.length}`);
    for (const e of errors.slice(0, 3)) console.log("  " + e.slice(0, 160));
    failed++;
  }
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
