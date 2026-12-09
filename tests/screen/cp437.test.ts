import { describe, expect, it } from "vitest";
import { chr, encodeCp437, toCp437 } from "../../src/screen";
import { CP437_CHARS, FONT_8X16 } from "../../src/screen/font8x16";

describe("CP437", () => {
  it("has 256 characters and 256 glyphs of 16 rows", () => {
    expect([...CP437_CHARS].length).toBe(256);
    expect(FONT_8X16.length).toBe(256 * 16);
  });

  it("round-trips every code through chr() and toCp437()", () => {
    for (let code = 0; code < 256; code++) {
      expect(toCp437(chr(code))).toBe(code);
    }
  });

  it("matches well-known GW-BASIC CHR$ codes", () => {
    expect(chr(196)).toBe("─"); // ─
    expect(chr(197)).toBe("┼"); // ┼
    expect(chr(177)).toBe("▒"); // ▒
    expect(chr(219)).toBe("█"); // █
    expect(chr(65)).toBe("A");
  });

  it("encodes strings and replaces unknown characters with ?", () => {
    expect(encodeCp437("A═")).toEqual([65, 205]);
    expect(encodeCp437("ğ")).toEqual([63]);
  });

  it("rejects codes outside 0-255", () => {
    expect(() => chr(256)).toThrow(RangeError);
    expect(() => chr(-1)).toThrow(RangeError);
  });
});
