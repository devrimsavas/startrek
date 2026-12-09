import { describe, expect, it } from "vitest";
import { Color, VgaScreen } from "../../src/screen";
import { FONT_8X16 } from "../../src/screen/font8x16";

const W = VgaScreen.WIDTH;

function countColor(screen: VgaScreen, color: number): number {
  let n = 0;
  for (const p of screen.pixels) if (p === color) n++;
  return n;
}

/** Check that the 8x16 cell at a text position matches a glyph from the font. */
function cellMatchesGlyph(screen: VgaScreen, row: number, col: number, code: number, fg: number, bg: number): boolean {
  for (let y = 0; y < 16; y++) {
    const bits = FONT_8X16[code * 16 + y] ?? 0;
    for (let x = 0; x < 8; x++) {
      const expected = bits & (0x80 >> x) ? fg : bg;
      if (screen.point((col - 1) * 8 + x, (row - 1) * 16 + y) !== expected) return false;
    }
  }
  return true;
}

describe("VgaScreen basics", () => {
  it("has VGA mode 12h dimensions and an 80x30 text grid", () => {
    expect(VgaScreen.WIDTH).toBe(640);
    expect(VgaScreen.HEIGHT).toBe(480);
    expect(VgaScreen.COLS).toBe(80);
    expect(VgaScreen.ROWS).toBe(30);
    expect(new VgaScreen().pixels.length).toBe(640 * 480);
  });

  it("clears to a color and bumps the version", () => {
    const s = new VgaScreen();
    const before = s.version;
    s.cls(Color.Blue);
    expect(countColor(s, Color.Blue)).toBe(640 * 480);
    expect(s.version).toBeGreaterThan(before);
  });

  it("ignores off-screen pixels and reports them as -1", () => {
    const s = new VgaScreen();
    expect(() => s.pset(-1, -1, Color.White)).not.toThrow();
    expect(() => s.pset(640, 480, Color.White)).not.toThrow();
    expect(s.point(-1, 0)).toBe(-1);
    expect(s.point(0, 480)).toBe(-1);
    expect(countColor(s, Color.White)).toBe(0);
  });

  it("wraps color values into 0-15", () => {
    const s = new VgaScreen();
    s.pset(0, 0, 17);
    expect(s.point(0, 0)).toBe(1);
  });
});

describe("text", () => {
  it("prints glyphs at the LOCATE position with current colors", () => {
    const s = new VgaScreen();
    s.color(Color.Yellow, Color.Blue);
    s.locate(3, 10);
    s.print("A");
    expect(cellMatchesGlyph(s, 3, 10, 65, Color.Yellow, Color.Blue)).toBe(true);
    expect(s.cursor).toEqual({ row: 3, col: 11 });
  });

  it("maps CP437 box-drawing characters", () => {
    const s = new VgaScreen();
    s.color(Color.White, Color.Black);
    s.locate(1, 1);
    s.print("═"); // ═ is CP437 205
    expect(cellMatchesGlyph(s, 1, 1, 205, Color.White, Color.Black)).toBe(true);
  });

  it("wraps at column 80", () => {
    const s = new VgaScreen();
    s.locate(1, 80);
    s.print("XY");
    expect(s.cursor).toEqual({ row: 2, col: 2 });
  });

  it("println moves to the next line", () => {
    const s = new VgaScreen();
    s.locate(5, 20);
    s.println("HELLO");
    expect(s.cursor).toEqual({ row: 6, col: 1 });
  });

  it("scrolls up when printing past the last row", () => {
    const s = new VgaScreen();
    s.color(Color.White, Color.Black);
    s.locate(30, 1);
    s.print("Z");
    s.println();
    expect(s.cursor).toEqual({ row: 30, col: 1 });
    // The Z moved from row 30 to row 29, and row 30 is blank.
    expect(cellMatchesGlyph(s, 29, 1, 90, Color.White, Color.Black)).toBe(true);
    expect(cellMatchesGlyph(s, 30, 1, 32, Color.White, Color.Black)).toBe(true);
  });

  it("printAt keeps the current colors", () => {
    const s = new VgaScreen();
    s.color(Color.Green, Color.Black);
    s.printAt(2, 2, "X", Color.Red, Color.White);
    expect(s.foreground).toBe(Color.Green);
    expect(s.background).toBe(Color.Black);
  });

  it("drawText with a null background leaves existing pixels", () => {
    const s = new VgaScreen();
    s.cls(Color.Blue);
    s.drawText(0, 0, " ", Color.White, null);
    expect(countColor(s, Color.Blue)).toBe(640 * 480);
  });

  it("clamps LOCATE to the screen", () => {
    const s = new VgaScreen();
    s.locate(99, 0);
    expect(s.cursor).toEqual({ row: 30, col: 1 });
  });
});

describe("graphics", () => {
  it("draws lines including both end points", () => {
    const s = new VgaScreen();
    s.line(10, 10, 20, 15, Color.White);
    expect(s.point(10, 10)).toBe(Color.White);
    expect(s.point(20, 15)).toBe(Color.White);
    s.line(5, 100, 5, 100, Color.Red);
    expect(s.point(5, 100)).toBe(Color.Red);
  });

  it("clips lines that leave the screen", () => {
    const s = new VgaScreen();
    expect(() => s.line(-100, -100, 800, 800, Color.White)).not.toThrow();
    expect(s.point(0, 0)).toBe(Color.White);
    expect(s.point(479, 479)).toBe(Color.White);
  });

  it("handles huge off-screen lines quickly", () => {
    const s = new VgaScreen();
    const start = performance.now();
    s.line(-1e9, 10, 1e9, 10, Color.White);
    s.line(-1e9, -1e9, -1e9 + 5, 1e9, Color.White); // fully outside
    expect(performance.now() - start).toBeLessThan(50);
    expect(countColor(s, Color.White)).toBe(640);
  });

  it("draws box outlines and filled boxes in any corner order", () => {
    const s = new VgaScreen();
    s.box(20, 20, 10, 10, Color.White);
    expect(countColor(s, Color.White)).toBe(40); // 11x11 outline
    expect(s.point(15, 15)).toBe(Color.Black);
    s.fillBox(30, 30, 39, 39, Color.Red);
    expect(countColor(s, Color.Red)).toBe(100);
  });

  it("draws circles symmetric around the center", () => {
    const s = new VgaScreen();
    s.circle(100, 100, 30, Color.White);
    expect(s.point(130, 100)).toBe(Color.White);
    expect(s.point(70, 100)).toBe(Color.White);
    expect(s.point(100, 130)).toBe(Color.White);
    expect(s.point(100, 70)).toBe(Color.White);
    expect(s.point(100, 100)).toBe(Color.Black);
  });

  it("applies the CIRCLE aspect ratio like GW-BASIC", () => {
    const flat = new VgaScreen();
    flat.circle(200, 200, 40, Color.White, 0.25); // wide: rx 40, ry 10
    expect(flat.point(240, 200)).toBe(Color.White);
    expect(flat.point(200, 210)).toBe(Color.White);
    expect(flat.point(200, 240)).toBe(Color.Black);

    const tall = new VgaScreen();
    tall.circle(200, 200, 40, Color.White, 4); // tall: rx 10, ry 40
    expect(tall.point(200, 240)).toBe(Color.White);
    expect(tall.point(210, 200)).toBe(Color.White);
  });

  it("fills circles", () => {
    const s = new VgaScreen();
    s.fillCircle(100, 100, 10, Color.Yellow);
    expect(s.point(100, 100)).toBe(Color.Yellow);
    expect(s.point(105, 105)).toBe(Color.Yellow);
    expect(s.point(111, 100)).toBe(Color.Black);
  });

  it("PAINT fills up to the border color only", () => {
    const s = new VgaScreen();
    s.box(10, 10, 50, 50, Color.White);
    s.paint(30, 30, Color.Blue, Color.White);
    expect(countColor(s, Color.Blue)).toBe(39 * 39);
    expect(s.point(5, 5)).toBe(Color.Black);
    expect(s.point(10, 10)).toBe(Color.White);
  });

  it("PAINT on the border color does nothing", () => {
    const s = new VgaScreen();
    s.box(10, 10, 50, 50, Color.White);
    s.paint(10, 10, Color.Blue, Color.White);
    expect(countColor(s, Color.Blue)).toBe(0);
  });

  it("PAINT terminates when the area already has the fill color", () => {
    const s = new VgaScreen();
    s.cls(Color.Blue);
    s.box(10, 10, 50, 50, Color.White);
    s.paint(30, 30, Color.Blue, Color.White);
    expect(s.point(30, 30)).toBe(Color.Blue);
  });

  it("PAINT fills a concave shape", () => {
    const s = new VgaScreen();
    // A "U" shape: the fill must go down one arm and up the other.
    s.box(0, 0, 60, 40, Color.White);
    s.line(20, 0, 20, 30, Color.White);
    s.line(40, 0, 40, 30, Color.White);
    s.line(20, 30, 40, 30, Color.White);
    s.paint(10, 10, Color.Red, Color.White);
    expect(s.point(50, 10)).toBe(Color.Red); // other arm
    expect(s.point(30, 10)).toBe(Color.Black); // inside the notch
  });
});

describe("GET and PUT", () => {
  it("GET copies a rectangle", () => {
    const s = new VgaScreen();
    s.pset(10, 10, Color.Red);
    s.pset(12, 11, Color.Green);
    const sprite = s.getImage(10, 10, 12, 11);
    expect(sprite.width).toBe(3);
    expect(sprite.height).toBe(2);
    expect(Array.from(sprite.pixels)).toEqual([4, 0, 0, 0, 0, 2]);
  });

  it("PUT with XOR twice restores the screen", () => {
    const s = new VgaScreen();
    s.cls(Color.Blue);
    s.circle(50, 50, 20, Color.White);
    const before = s.pixels.slice();
    const sprite = VgaScreen.spriteFromRows(["f0f", "0a0", "f0f"]);
    s.putImage(45, 45, sprite, "xor");
    expect(Array.from(s.pixels)).not.toEqual(Array.from(before));
    s.putImage(45, 45, sprite, "xor");
    expect(Array.from(s.pixels)).toEqual(Array.from(before));
  });

  it("supports PSET, PRESET, AND and OR modes", () => {
    const sprite = VgaScreen.spriteFromRows(["5"]);
    const run = (mode: "pset" | "preset" | "and" | "or"): number => {
      const s = new VgaScreen();
      s.pset(0, 0, 0b0110);
      s.putImage(0, 0, sprite, mode);
      return s.point(0, 0);
    };
    expect(run("pset")).toBe(5);
    expect(run("preset")).toBe(10);
    expect(run("and")).toBe(0b0100);
    expect(run("or")).toBe(0b0111);
  });

  it("clips sprites at the screen edge", () => {
    const s = new VgaScreen();
    const sprite = VgaScreen.spriteFromRows(["ff", "ff"]);
    expect(() => s.putImage(639, 479, sprite, "pset")).not.toThrow();
    expect(s.point(639, 479)).toBe(15);
    expect(countColor(s, 15)).toBe(1);
  });
});

describe("palette", () => {
  it("can change and reset palette entries", () => {
    const s = new VgaScreen();
    const before = s.version;
    s.setPaletteColor(Color.Red, 0x123456);
    expect(s.getPalette()[Color.Red]).toBe(0x123456);
    expect(s.version).toBeGreaterThan(before);
    s.resetPalette();
    expect(s.getPalette()[Color.Red]).toBe(0xaa0000);
  });
});

describe("pixel buffer layout", () => {
  it("stores pixels row by row", () => {
    const s = new VgaScreen();
    s.pset(3, 2, Color.White);
    expect(s.pixels[2 * W + 3]).toBe(Color.White);
  });
});
