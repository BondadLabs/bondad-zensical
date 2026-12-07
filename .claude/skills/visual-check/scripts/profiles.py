#!/usr/bin/env python3
"""Build the demo site once per navigation feature profile.

The theme has to work with any combination of Zensical's navigation
features, not only the one the design uses. Each profile is the demo's own
zensical.toml with the layout-related feature flags replaced; every other
setting and flag is kept.

  profiles.py list                  profiles and their flags
  profiles.py build [NAME...]       build all (or the named) profiles into
                                    .cache/profiles/<name>/site/
  profiles.py check [NAME...] [-- CHECK_ARGS]
                                    build, then run check.mjs on each and
                                    print one line per profile (plus any
                                    FAIL lines); CHECK_ARGS go to check.mjs,
                                    e.g. -- --pages notes/ --widths 1280,390
  profiles.py serve [--port N]      serve .cache/profiles/ for a browser:
                                    http://127.0.0.1:N/<name>/site/

Or check one by hand with
  node check.mjs --site .cache/profiles/<name>/site --out .cache/visual-check/<name>

Zensical only accepts a docs_dir inside the config's folder (and resolves
symlinks), so each profile gets a copy of docs/. Standard library only.
"""

from __future__ import annotations

import argparse
import functools
import http.server
import re
import shutil
import subprocess
import sys
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / ".cache" / "profiles"

# Flags that change layout; profiles set these, everything else is kept.
LAYOUT = {
    "navigation.tabs", "navigation.tabs.sticky", "navigation.sections",
    "navigation.expand", "navigation.prune", "navigation.indexes",
    "navigation.path", "navigation.footer", "navigation.top",
    "toc.follow", "toc.integrate",
}

PROFILES = {
    # What the design (and Bondad-KB) uses; the demo's zensical.toml too.
    "reference": ["navigation.tabs", "navigation.tabs.sticky", "navigation.sections",
               "navigation.indexes", "navigation.path", "toc.follow"],
    # Tabs that scroll away, below the header.
    "tabs": ["navigation.tabs", "navigation.sections", "navigation.indexes"],
    # No layout flags at all: full nav tree in the sidebar.
    "minimal": [],
    # "On this page" inside the left sidebar (incompatible with indexes).
    "integrate": ["navigation.sections", "toc.integrate"],
    # Collapsible sidebar, all expanded.
    "expand": ["navigation.expand"],
    # Only the visible part of the nav rendered (incompatible with expand).
    "prune": ["navigation.tabs", "navigation.prune", "navigation.indexes"],
    # The optional extras: previous/next footer links and back-to-top.
    "extras": ["navigation.tabs", "navigation.sections", "navigation.indexes",
               "navigation.path", "navigation.footer", "navigation.top"],
}


def config_for(flags: list[str]) -> str:
    text = (ROOT / "zensical.toml").read_text()
    features = tomllib.loads(text)["project"]["theme"].get("features", [])
    kept = [f for f in features if f not in LAYOUT]
    block = "features = [\n" + "".join(f'  "{f}",\n' for f in kept + flags) + "]"
    if re.search(r"(?m)^features\s*=\s*\[", text):
        return re.sub(r"(?ms)^features\s*=\s*\[.*?^\]", block, text, count=1)
    return text.replace("[project.theme]\n", "[project.theme]\n" + block + "\n", 1)


def build(names: list[str]) -> int:
    failed = 0
    for name in names or list(PROFILES):
        if name not in PROFILES:
            sys.exit(f"unknown profile {name!r}; see `profiles.py list`")
        folder = OUT / name
        shutil.rmtree(folder / "docs", ignore_errors=True)
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copytree(ROOT / "docs", folder / "docs")
        (folder / "zensical.toml").write_text(config_for(PROFILES[name]))
        result = subprocess.run(
            ["uv", "run", "--project", str(ROOT), "zensical", "build", "--clean",
             "-f", str(folder / "zensical.toml")],
            capture_output=True, text=True)
        log = re.sub(r"\x1b\[[0-9;]*m", "", result.stdout + result.stderr)
        summary = next((l.strip() for l in log.splitlines()
                        if "issues" in l.lower() or "error" in l.lower()), "built")
        ok = result.returncode == 0 and "No issues found" in log
        failed += not ok
        print(f"{'ok  ' if ok else 'FAIL'} {name:10} {summary}")
        if not ok:
            print(log, file=sys.stderr)
    return 1 if failed else 0


def check(names: list[str], check_args: list[str]) -> int:
    names = names or list(PROFILES)
    if build(names):
        return 1
    script = Path(__file__).with_name("check.mjs")
    failed = 0
    for name in names:
        result = subprocess.run(
            ["node", str(script), "--site", str(OUT / name / "site"),
             "--out", str(ROOT / ".cache" / "visual-check" / name), *check_args],
            capture_output=True, text=True)
        lines = result.stdout.splitlines()
        fails = [l for l in lines if l.startswith("FAIL")]
        warns = sum(l.startswith("warn") for l in lines)
        runs = sum(l[:4] in ("FAIL", "warn", " ok ") for l in lines)
        ok = result.returncode == 0 and not fails
        failed += not ok
        print(f"{'ok  ' if ok else 'FAIL'} {name:10} {runs} runs, {len(fails)} failed, {warns} with warnings")
        for line in fails:
            print("     " + line)
        if result.returncode not in (0, 1):
            print(result.stderr.strip()[-2000:], file=sys.stderr)
    return 1 if failed else 0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("list")
    p = sub.add_parser("build")
    p.add_argument("names", nargs="*")
    p = sub.add_parser("check")
    p.add_argument("names", nargs="*")
    p = sub.add_parser("serve")
    p.add_argument("--port", type=int, default=8931)
    argv = sys.argv[1:]
    check_args = argv[argv.index("--") + 1:] if "--" in argv else []
    args = parser.parse_args(argv[:argv.index("--")] if "--" in argv else argv)

    if args.command == "list":
        for name, flags in PROFILES.items():
            print(f"{name:10} {', '.join(flags) or '(no layout flags)'}")
    elif args.command == "build":
        sys.exit(build(args.names))
    elif args.command == "check":
        sys.exit(check(args.names, check_args))
    else:
        handler = functools.partial(http.server.SimpleHTTPRequestHandler,
                                    directory=str(OUT))
        print(f"serving http://127.0.0.1:{args.port}/<profile>/site/")
        http.server.ThreadingHTTPServer(("127.0.0.1", args.port), handler).serve_forever()


if __name__ == "__main__":
    main()
