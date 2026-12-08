import { describe, expect, it } from "vitest";
import { unpositionedScrollers } from "./lib/scrollers";
import styles from "./styles.css?raw";

describe("the stylesheet", () => {
  it("positions every scroller, so a .sr-only label inside one can't widen the page", () => {
    // Vitest blanks CSS unless vite.config.ts lets this import through: never check an empty file.
    expect(styles).toContain(".sr-only {");
    expect(unpositionedScrollers(styles)).toEqual([]);
  });
});
