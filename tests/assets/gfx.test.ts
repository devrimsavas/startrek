import { describe, expect, it } from "vitest";
import { rgbaToIndices } from "../../src/assets/gfx";
import { GFX } from "../../src/assets/gfxList";

describe("rgbaToIndices", () => {
  it("maps exact VGA colors to their palette index", () => {
    const rgba = new Uint8Array([
      0x00, 0x00, 0x00, 255, // black
      0x55, 0xff, 0xff, 255, // light cyan
      0xff, 0xff, 0xff, 255, // white
    ]);
    expect(Array.from(rgbaToIndices(rgba))).toEqual([0, 11, 15]);
  });

  it("maps other colors to the nearest palette entry", () => {
    const rgba = new Uint8Array([0xf0, 0xf0, 0x60, 255, 0x10, 0x10, 0xb0, 255]);
    expect(Array.from(rgbaToIndices(rgba))).toEqual([14, 1]);
  });
});

describe("converted image list", () => {
  it("lists the bridge and all ten viewer pictures", () => {
    expect(GFX.bridge).toEqual({ width: 640, height: 400 });
    for (const letter of "abcdefghij") {
      expect(GFX[`viewer-${letter}` as keyof typeof GFX]).toEqual({ width: 640, height: 192 });
    }
  });
});
