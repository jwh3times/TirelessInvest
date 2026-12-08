// Which stylesheet rules make a scroller without positioning it (#239). A scroll container that
// isn't positioned lets an absolutely positioned `.sr-only` label inside it escape its clipping:
// the label's containing block lies outside the scroller, so the label counts toward the page's
// own width and the whole page scrolls sideways (#173). So every scroller in the stylesheet is
// positioned, and styles.test.ts holds it to that with this check. No React and no browser
// (scrollers.test.ts).

const OVERFLOW = new Set(["overflow", "overflow-x", "overflow-y"]);
const SCROLLS = new Set(["auto", "scroll"]);
/** A block holding no other block: a rule's declarations, with the selector before it. */
const INNERMOST = /([^{}]*)\{([^{}]*)\}/g;

/**
 * The selectors of the rules in `css` that make a scroll container without positioning it.
 *
 * A rule makes a scroll container when `overflow`, `overflow-x` or `overflow-y` has `auto` or
 * `scroll` among its values: either axis will do, since `overflow-y: auto` turns a visible
 * `overflow-x` into `auto` too. It positions its box when its last `position` isn't `static`.
 * Each rule is read on its own, so a scroller positioned only by another rule is still named.
 * Throws on a nested rule (native CSS nesting), whose parent's declarations it can't read.
 */
export function unpositionedScrollers(css: string): string[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  refuseNesting(source);
  const unpositioned: string[] = [];
  for (const [, selector, body] of source.matchAll(INNERMOST)) {
    let scrolls = false;
    let position = "static";
    for (const declaration of body.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon < 0) continue;
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const values = declaration.slice(colon + 1).trim().toLowerCase().split(/\s+/);
      if (OVERFLOW.has(property) && values.some((v) => SCROLLS.has(v))) scrolls = true;
      if (property === "position") position = values[0];
    }
    if (scrolls && position === "static") unpositioned.push(selector.trim().replace(/\s+/g, " "));
  }
  return unpositioned;
}

/** Peels rules off from the inside out: every block left holding others must be an at-rule. */
function refuseNesting(source: string) {
  let rest = source.replace(INNERMOST, "");
  while (rest.includes("{")) {
    for (const [, prelude] of rest.matchAll(INNERMOST)) {
      if (!prelude.trim().startsWith("@")) {
        throw new Error(`nested rule in "${prelude.trim().replace(/\s+/g, " ")}"`);
      }
    }
    rest = rest.replace(INNERMOST, "");
  }
}
