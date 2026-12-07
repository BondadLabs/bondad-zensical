/*
 * Footer Light / Dark / System switch (wide screens; narrow ones use the
 * header's toggle, see bondad.css section 7).
 *
 * The buttons don't switch anything themselves: each clicks one of
 * Zensical's palette inputs (#__palette_<n>, still in the header form),
 * so Zensical applies and remembers the choice exactly as with its own
 * toggle. This file only forwards the click and mirrors the checked input
 * into aria-pressed. The footer is replaced on every instant navigation,
 * so listeners are delegated and the state is re-synced on document$.
 */
(function () {
  function current() {
    var checked = document.querySelector('input[name="__palette"]:checked');
    if (checked) return checked.id.replace("__palette_", "");
    var saved = typeof __md_get === "function" && __md_get("__palette");
    return saved && saved.index != null ? String(saved.index) : null;
  }

  function sync() {
    var index = current();
    document.querySelectorAll("[data-bondad-palette]").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.bondadPalette === index));
    });
  }

  document.addEventListener("click", function (event) {
    var button = event.target.closest && event.target.closest("[data-bondad-palette]");
    if (!button) return;
    var input = document.getElementById("__palette_" + button.dataset.bondadPalette);
    if (input && !input.checked) input.click();
    sync();
  });

  document.addEventListener("change", function (event) {
    if (event.target.name === "__palette") sync();
  });

  if (window.document$) window.document$.subscribe(sync);
  else document.addEventListener("DOMContentLoaded", sync);
})();
