import { describe, expect, it } from "vitest";
import { unpositionedScrollers } from "./scrollers";

describe("unpositionedScrollers", () => {
  it("names a sideways scroller that is not positioned", () => {
    expect(unpositionedScrollers(".table-card { padding: 0; overflow-x: auto; }")).toEqual([
      ".table-card",
    ]);
  });

  it("passes a scroller that is positioned", () => {
    const css = `
      .a { overflow-x: auto; position: relative; }
      .b { position: sticky; top: 0; overflow-x: scroll; }
      .c { overflow: auto; position: absolute; }`;
    expect(unpositionedScrollers(css)).toEqual([]);
  });

  it("names a scroller whose last position is static", () => {
    expect(unpositionedScrollers(".a { position: relative; overflow-x: auto; position: static; }"))
      .toEqual([".a"]);
  });

  it("counts every declaration that makes a scroll container", () => {
    // overflow-y: auto turns a visible overflow-x into auto, so the box can scroll sideways too.
    const css = `
      .x { overflow-x: scroll; }
      .y { max-height: 420px; overflow-y: auto; }
      .both { overflow: auto; }
      .pair { overflow: hidden auto; }`;
    expect(unpositionedScrollers(css)).toEqual([".x", ".y", ".both", ".pair"]);
  });

  it("ignores boxes that clip or show their overflow, and other overflow properties", () => {
    const css = `
      .clipped { overflow: hidden; }
      .shown { overflow: visible; }
      .cut { overflow-x: clip; }
      .text { overflow-wrap: anywhere; text-overflow: ellipsis; }
      .centred { margin: 0 auto; }`;
    expect(unpositionedScrollers(css)).toEqual([]);
  });

  it("reads rules inside media queries, and skips comments", () => {
    const css = `
      /* .commented { overflow-x: auto; } */
      @media (max-width: 759px) {
        .filter-row { flex-wrap: nowrap; overflow-x: auto; }
        .search { max-width: none; }
      }
      .after { overflow-x: auto; /* no position here */ }`;
    expect(unpositionedScrollers(css)).toEqual([".filter-row", ".after"]);
  });

  it("reads a rule that follows an at-statement", () => {
    expect(unpositionedScrollers('@import "x.css";\n.a { overflow-x: auto; }')).toEqual([".a"]);
  });

  it("reads properties and values in any case, as CSS does", () => {
    expect(unpositionedScrollers(".a { OVERFLOW-X: Auto; } .b { Overflow: auto; Position: Relative; }"))
      .toEqual([".a"]);
  });

  it("reads a position marked !important by its keyword", () => {
    expect(unpositionedScrollers(".a { overflow-x: auto; position: static !important; }"))
      .toEqual([".a"]);
  });

  it("refuses a nested rule rather than skip its parent's declarations", () => {
    expect(() => unpositionedScrollers(".a { overflow-x: auto; .b { color: red; } }"))
      .toThrow(/nested rule in "\.a"/);
  });

  it("refuses a rule holding a nested at-rule, and names the rule, not its declarations", () => {
    expect(() => unpositionedScrollers(".a {\n  @media (max-width: 759px) { .b { color: red; } }\n}"))
      .toThrow(/nested rule in "\.a"/);
    expect(() => unpositionedScrollers(".a { overflow-x: auto; @media (width < 1px) { .b { } } }"))
      .toThrow(/nested rule in "\.a"$/);
  });

  it("refuses a stray closing brace, and a block left open", () => {
    expect(() => unpositionedScrollers(".a { overflow-x: auto; } }")).toThrow(/unbalanced braces/);
    expect(() => unpositionedScrollers(".a { overflow-x: auto;")).toThrow(/unbalanced braces/);
  });

  it("names a selector list once, with its whitespace collapsed", () => {
    expect(unpositionedScrollers(".a,\n  .b   .c { overflow-x: auto; }")).toEqual([".a, .b .c"]);
  });
});
