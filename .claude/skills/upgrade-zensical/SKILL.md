---
name: upgrade-zensical
description: Move the bondad theme to a new Zensical release and keep it compatible. Use when asked to upgrade or bump Zensical, when `upstream.py versions` reports a newer release, or when the theme breaks after a Zensical update.
---

# Upgrading Zensical

The theme pins `zensical` exactly in `pyproject.toml`; each zensical release
pins one `zensical-ui` (the theme, templates and JS). Upgrades are a
reviewed change, never a silent drift. Tools are in the
[zensical-upstream](../zensical-upstream/SKILL.md) skill
(`U=.claude/skills/zensical-upstream/scripts/upstream.py`).

## Steps

1. **See what's new.** `python3 $U versions`. Read the release notes for
   every version in between (github.com/zensical/zensical/releases) and
   note new features, removed options and template changes.

2. **Diff what we depend on**, before touching anything:

   ```sh
   python3 $U diff --to z<new zensical version>
   ```

   It diffs each overridden file from the version in its "Based on" header
   to the new one, lists templates added or removed upstream, and diffs the
   search dialog's CSS. Exit code 0 means none of it changed.

3. **Bump the pin**: `zensical==<new>` in `pyproject.toml`, then
   `uv lock && uv sync`.

4. **Port each changed override.** For every overridden file in the diff:
   take the new upstream file (`python3 $U show <path> --ui <new ui>`),
   re-apply the changes listed in the file's "Changed:" header, keep
   upstream's new markup, hooks and feature checks, and update the "Based
   on" version. Don't patch our old copy forward; rebuild it from the new
   upstream so nothing upstream added gets lost. Run
   `python3 $U overrides`: every line must show the new version.

5. **Check the hooks.** `python3 $U hooks --ui <new>`; if the JS now looks
   for a hook our overrides don't render, add it.

6. **Search dialog.** If its CSS changed, open search on the demo site and
   check the restyle still applies (it targets roles and attributes, never
   minified classes; fix any selector that relied on structure that moved).

7. **New upstream features.** If a release adds something the theme
   should style (a new component, a new admonition type, a new partial),
   style it in `bondad.css` or note it for the user. Don't leave it with
   Zensical's look under the bondad schemes.

8. **Verify** with the [visual-check](../visual-check/SKILL.md) skill: the
   demo builds with no warnings (`uv run zensical build --clean`), the
   checks pass in every profile (`profiles.py check`), and full-page
   screenshots (`--full`) match the previous release's. Compare them,
   don't only run the script.

9. **Commit** as `Upgrade Zensical to <version>`, listing ported overrides
   and anything the user should look at. Bump the theme's patch version if
   it's otherwise unchanged. Don't push or tag without asking.

If a release changes something the design relies on so much that porting
would mean rewriting (a removed hook, a new layout system), stop and report
the options to the user instead of rewriting.
