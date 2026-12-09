// Which stylesheet rules make a scroller without positioning it (#239). A scroll container that
// isn't positioned lets an absolutely positioned `.sr-only` label inside it escape its clipping:
// the label's containing block lies outside the scroller, so the label counts toward the page's
// own width and the whole page scrolls sideways (#173). So every scroller in the stylesheet is
// positioned, and styles.test.ts holds it to that with this check. No React and no browser
// (scrollers.test.ts).

const OVERFLOW = new Set(["overflow", "overflow-x", "overflow-y"]);
const SCROLLS = new Set(["auto", "scroll"]);

/**
 * The selectors of the rules in `css` that make a scroll container without positioning it.
 *
 * A rule makes a scroll container when `overflow`, `overflow-x` or `overflow-y` has `auto` or
 * `scroll` among its values: either axis will do, since `overflow-y: auto` turns a visible
 * `overflow-x` into `auto` too. It positions its box when its last `position` isn't `static`.
 * Each rule is read on its own, so a scroller positioned only by another rule is still named.
 * Throws on a nested rule (native CSS nesting), whose declarations this can't read reliably.
 */
export function unpositionedScrollers(css: string): string[] {
  const unpositioned: string[] = [];
  for (const { selector, body } of rules(css)) {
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
    if (scrolls && position === "static") unpositioned.push(selector);
  }
  return unpositioned;
}

/** Each style rule's selector (whitespace collapsed) and declarations, at-rules looked inside. */
function rules(css: string): { selector: string; body: string }[] {
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: { selector: string; body: string }[] = [];
  const open: { prelude: string; bodyStart: number }[] = [];
  let preludeStart = 0;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (c === ";") {
      preludeStart = i + 1;
    } else if (c === "{") {
      const parent = open.at(-1);
      if (parent && !parent.prelude.startsWith("@")) throw new Error(`nested rule in "${parent.prelude}"`);
      const prelude = source.slice(preludeStart, i).trim().replace(/\s+/g, " ");
      open.push({ prelude, bodyStart: i + 1 });
      preludeStart = i + 1;
    } else if (c === "}") {
      const block = open.pop();
      if (!block) throw new Error("unbalanced braces");
      if (!block.prelude.startsWith("@")) found.push({ selector: block.prelude, body: source.slice(block.bodyStart, i) });
      preludeStart = i + 1;
    }
  }
  if (open.length > 0) throw new Error("unbalanced braces");
  return found;
}
