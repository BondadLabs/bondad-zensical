#!/usr/bin/env python3
"""Compare the bondad theme with Zensical's own theme (the zensical-ui package).

No upstream files are stored in this repo. The pinned Zensical version is the
baseline: wheels are downloaded from PyPI on demand into .tool-cache/upstream/
(git-ignored) and read from there.

  upstream.py versions              pinned and latest zensical / zensical-ui
  upstream.py overrides             our templates that replace an upstream one,
                                    with the version each says it is based on
  upstream.py show PATH [--ui V]    print an upstream template, e.g.
                                    partials/toc.html
  upstream.py diff [--from V] [--to V] [PATH...]
                                    what changed upstream between two
                                    zensical-ui versions, in the files we
                                    override (or the given paths), plus new
                                    and removed upstream templates and the
                                    search dialog's CSS. --from defaults to
                                    each file's "Based on" version, --to to
                                    the latest release.
  upstream.py hooks [--ui V]        data-md-component hooks and other markup
                                    the upstream JavaScript looks for
  upstream.py search-css [--ui V]   the search dialog's shadow-root CSS, one
                                    rule per line
  upstream.py css PATTERN [--ui V] [--variant modern|classic] [--decl]
                                    upstream rules whose selector matches the
                                    regex PATTERN (with --decl: whose
                                    declarations match), each with its
                                    @media/@supports context, from main.css
                                    and palette.css of the variant pages load
                                    (modern by default)

Versions are zensical-ui versions (0.0.44) or zensical versions prefixed with
"z" (z0.1.5), which resolve to the zensical-ui that release pins.

Standard library only; Python 3.11+.
"""

from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
import tomllib
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
THEME = ROOT / "src" / "bondad_zensical"
CACHE = ROOT / ".tool-cache" / "upstream"
PREFIX = "zensical_ui/templates/"
BASED_ON = re.compile(r"Based on zensical-ui (\d+\.\d+\.\d+)")


# ------------------------------------------------------------------ PyPI

def pypi(project: str, version: str | None = None) -> dict:
    url = f"https://pypi.org/pypi/{project}/{version + '/' if version else ''}json"
    with urllib.request.urlopen(url, timeout=30) as response:
        return json.load(response)


def ui_for_zensical(version: str) -> str:
    for requirement in pypi("zensical", version)["info"]["requires_dist"] or []:
        match = re.match(r"zensical-ui\s*==\s*([\d.]+)", requirement)
        if match:
            return match.group(1)
    sys.exit(f"zensical {version} does not pin an exact zensical-ui version")


def resolve(version: str | None) -> str:
    if not version or version == "latest":
        return pypi("zensical-ui")["info"]["version"]
    if version == "pinned":
        return pinned()[1]
    if version.startswith("z"):
        return ui_for_zensical(version[1:])
    return version


def pinned() -> tuple[str, str]:
    """(zensical, zensical-ui) versions from uv.lock."""
    lock = tomllib.loads((ROOT / "uv.lock").read_text())
    found = {p["name"]: p["version"] for p in lock.get("package", [])}
    if "zensical" not in found or "zensical-ui" not in found:
        sys.exit("uv.lock has no zensical / zensical-ui entry; run `uv lock`")
    return found["zensical"], found["zensical-ui"]


def wheel(version: str) -> zipfile.ZipFile:
    path = CACHE / f"zensical_ui-{version}-py3-none-any.whl"
    if not path.exists():
        files = pypi("zensical-ui", version)["urls"]
        url = next((f["url"] for f in files if f["filename"].endswith(".whl")), None)
        if not url:
            sys.exit(f"no wheel for zensical-ui {version}")
        CACHE.mkdir(parents=True, exist_ok=True)
        print(f"downloading zensical-ui {version} …", file=sys.stderr)
        urllib.request.urlretrieve(url, path)
    return zipfile.ZipFile(path)


def templates(version: str) -> dict[str, str]:
    """Upstream template text by path (relative to templates/), no icons."""
    out = {}
    with wheel(version) as archive:
        for name in archive.namelist():
            if not name.startswith(PREFIX) or name.endswith("/"):
                continue
            rel = name[len(PREFIX):]
            if rel.endswith((".html", ".yml", ".xml")) and not rel.startswith(".icons/"):
                out[rel] = archive.read(name).decode("utf-8")
    return out


def bundle(version: str) -> str:
    with wheel(version) as archive:
        for name in archive.namelist():
            if re.search(r"assets/javascripts/bundle\.[0-9a-f]+\.min\.js$", name):
                return archive.read(name).decode("utf-8")
    sys.exit(f"no JavaScript bundle in zensical-ui {version}")


# ------------------------------------------------------------ Overrides

def ours() -> dict[str, Path]:
    return {
        str(p.relative_to(THEME)): p
        for p in THEME.rglob("*")
        if p.is_file() and p.suffix in (".html", ".yml", ".xml")
    }


def overrides(version: str) -> list[tuple[str, Path, str | None]]:
    upstream = templates(version)
    result = []
    for rel, path in sorted(ours().items()):
        # main.html is every theme's entry point (upstream's only extends
        # base.html), not an override to keep in sync.
        if rel in upstream and rel not in ("mkdocs_theme.yml", "main.html"):
            match = BASED_ON.search(path.read_text())
            result.append((rel, path, match.group(1) if match else None))
    return result


# ------------------------------------------------------ Search dialog CSS

def search_css(version: str) -> str:
    """The CSS string Zensical appends to the search dialog's shadow root."""
    js = bundle(version)
    anchor = js.find('attachShadow({mode:"open"})')
    if anchor < 0:
        return ""
    window = js[anchor:anchor + 400]
    match = re.search(r'C\("style",\{\},(\w+)\.toString\(\)\)', window) or \
        re.search(r'"style",\{\},(\w+)', window)
    if not match:
        return ""
    name = match.group(1)
    start = re.search(r"(?:var|let|const)\s+" + re.escape(name) + r"\s*=\s*'", js)
    if not start:
        return ""
    i, out = start.end(), []
    while i < len(js) and js[i] != "'":
        if js[i] == "\\":
            out.append(js[i:i + 2])
            i += 2
        else:
            out.append(js[i])
            i += 1
    return "".join(out)


def css_rules(css: str) -> list[str]:
    """One rule (or at-rule header) per line, for readable diffs."""
    css = re.sub(r"\}", "}\n", css)
    return [line.strip() for line in css.splitlines() if line.strip()]


# ------------------------------------------------------- Stylesheets

def stylesheets(version: str, variant: str) -> dict[str, str]:
    """main and palette CSS of a variant, by short name."""
    out = {}
    pattern = re.compile(rf"assets/stylesheets/{variant}/(main|palette)\.[0-9a-f]+\.min\.css$")
    with wheel(version) as archive:
        for name in archive.namelist():
            match = pattern.search(name)
            if match:
                out[match.group(1)] = archive.read(name).decode("utf-8")
    if not out:
        sys.exit(f"no {variant} stylesheets in zensical-ui {version}")
    return out


def walk_css(css: str, context: tuple[str, ...] = ()):
    """Yield (at-rule context, selector, declarations) for every rule."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    i, n = 0, len(css)
    while i < n:
        start = css.find("{", i)
        if start < 0:
            return
        head = css[i:start].strip()
        # Find the matching close brace, skipping strings.
        depth, j, quote = 1, start + 1, None
        while j < n and depth:
            c = css[j]
            if quote:
                if c == "\\":
                    j += 1
                elif c == quote:
                    quote = None
            elif c in "\"'":
                quote = c
            elif c == "{":
                depth += 1
            elif c == "}":
                depth -= 1
            j += 1
        body = css[start + 1:j - 1]
        if head.startswith(("@media", "@supports", "@layer", "@container")):
            yield from walk_css(body, context + (head,))
        elif not head.startswith("@"):
            yield context, head, body.strip()
        i = j


# ------------------------------------------------------------- Hooks

HOOK_PATTERNS = [
    r"\[data-md-component=([a-z-]+)\]",
    r'data-md-component="([a-z-]+)"',
    r"data-md-toggle=([a-z-]+)",
    r"getElementById\(\"(__[a-z_]+)\"\)",
]


def hooks(version: str) -> dict[str, list[str]]:
    found: dict[str, set[str]] = {"javascript": set(), "templates": set()}
    js = bundle(version)
    for pattern in HOOK_PATTERNS:
        found["javascript"].update(re.findall(pattern, js))
    for text in templates(version).values():
        found["templates"].update(re.findall(r'data-md-component="([a-z-]+)"', text))
    return {k: sorted(v) for k, v in found.items()}


# -------------------------------------------------------------- Commands

def cmd_versions(_: argparse.Namespace) -> None:
    z, ui = pinned()
    latest_z = pypi("zensical")["info"]["version"]
    latest_ui = ui_for_zensical(latest_z)
    print(f"pinned  zensical {z}  (zensical-ui {ui})")
    print(f"latest  zensical {latest_z}  (zensical-ui {latest_ui})")
    if (z, ui) != (latest_z, latest_ui):
        print("→ an upgrade is available")


def cmd_overrides(_: argparse.Namespace) -> None:
    _, ui = pinned()
    rows = overrides(ui)
    if not rows:
        print("no upstream templates are overridden")
    for rel, _, based in rows:
        note = "" if based == ui else ("  ← no 'Based on' header" if not based
                                       else f"  ← based on {based}, pinned is {ui}")
        print(f"{rel:40} based on {based or '?'}{note}")
    extra = sorted(set(ours()) - {r for r, _, _ in rows} - {"mkdocs_theme.yml", "main.html"})
    if extra:
        print("\ntheme-only templates (no upstream counterpart):")
        for rel in extra:
            print(f"  {rel}")


def cmd_show(args: argparse.Namespace) -> None:
    version = resolve(args.ui or "pinned")
    text = templates(version).get(args.path)
    if text is None:
        sys.exit(f"{args.path} is not a template in zensical-ui {version}")
    print(text, end="")


def cmd_diff(args: argparse.Namespace) -> None:
    _, pinned_ui = pinned()
    new = resolve(args.to)
    new_templates = templates(new)
    targets = args.paths or [rel for rel, _, _ in overrides(pinned_ui)]
    based = {rel: b for rel, _, b in overrides(pinned_ui)}
    changed = 0
    for rel in targets:
        old = resolve(args.frm) if args.frm else (based.get(rel) or pinned_ui)
        before = templates(old).get(rel)
        after = new_templates.get(rel)
        if after is None:
            print(f"!! {rel}: removed upstream in {new}")
            changed += 1
            continue
        if before is None:
            print(f"!! {rel}: not in {old}")
            continue
        lines = list(difflib.unified_diff(
            before.splitlines(), after.splitlines(),
            f"{old}/{rel}", f"{new}/{rel}", lineterm=""))
        if lines:
            changed += 1
            print("\n".join(lines))
        else:
            print(f"== {rel}: unchanged {old} → {new}")

    old_all = templates(resolve(args.frm) if args.frm else pinned_ui)
    added = sorted(set(new_templates) - set(old_all))
    removed = sorted(set(old_all) - set(new_templates))
    if added:
        print("\n++ new upstream templates:", ", ".join(added))
    if removed:
        print("\n-- removed upstream templates:", ", ".join(removed))

    old_css = css_rules(search_css(resolve(args.frm) if args.frm else pinned_ui))
    new_css = css_rules(search_css(new))
    css_diff = list(difflib.unified_diff(old_css, new_css, "search.css (old)",
                                         "search.css (new)", lineterm="", n=0))
    print("\n== search dialog CSS: " + ("changed" if css_diff else "unchanged"))
    if css_diff:
        print("\n".join(css_diff))
        changed += 1
    sys.exit(1 if changed else 0)


def cmd_hooks(args: argparse.Namespace) -> None:
    for where, names in hooks(resolve(args.ui or "pinned")).items():
        print(f"{where}: {', '.join(names)}")


def cmd_search_css(args: argparse.Namespace) -> None:
    css = search_css(resolve(args.ui or "pinned"))
    if not css:
        sys.exit("could not find the search dialog CSS in the bundle")
    print("\n".join(css_rules(css)))


def cmd_css(args: argparse.Namespace) -> None:
    pattern = re.compile(args.pattern)
    found = 0
    for name, css in stylesheets(resolve(args.ui or "pinned"), args.variant).items():
        for context, selector, body in walk_css(css):
            if pattern.search(body if args.decl else selector):
                found += 1
                # Inline SVG icons are long and rarely what you're after.
                body = re.sub(r'url\("data:[^"]*"\)', "url(data:…)", body)
                where = ([name] if name != "main" else []) + list(context)
                print(f"{' '.join(where) + ' → ' if where else ''}{selector} {{{body}}}")
    if not found:
        sys.exit(f"no upstream rule matches {args.pattern!r}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("versions").set_defaults(func=cmd_versions)
    sub.add_parser("overrides").set_defaults(func=cmd_overrides)
    p = sub.add_parser("show")
    p.add_argument("path")
    p.add_argument("--ui")
    p.set_defaults(func=cmd_show)
    p = sub.add_parser("diff")
    p.add_argument("--from", dest="frm")
    p.add_argument("--to")
    p.add_argument("paths", nargs="*")
    p.set_defaults(func=cmd_diff)
    p = sub.add_parser("css")
    p.add_argument("pattern")
    p.add_argument("--ui")
    p.add_argument("--variant", default="modern", choices=("modern", "classic"))
    p.add_argument("--decl", action="store_true")
    p.set_defaults(func=cmd_css)
    for name, func in (("hooks", cmd_hooks), ("search-css", cmd_search_css)):
        p = sub.add_parser(name)
        p.add_argument("--ui")
        p.set_defaults(func=func)
    args = parser.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
