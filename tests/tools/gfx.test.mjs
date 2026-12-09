import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { Bitmap, readScreenDump, readSplitDump } from "../../tools/gfx/cga.mjs";
import { colorize, scaleRows } from "../../tools/gfx/colorize.mjs";
import { labelDither, NO_PATTERN, PATTERNS } from "../../tools/gfx/dither.mjs";
import { writeIndexedPng } from "../../tools/gfx/png.mjs";

const tmp = mkdtempSync(join(tmpdir(), "gfx-test-"));

function bsave(memory) {
  const header = Buffer.from([0xfd, 0x00, 0xb8, 0x00, 0x00, 0, 0]);
  header.writeUInt16LE(memory.length, 5);
  return Buffer.concat([header, Buffer.from(memory)]);
}

/** Build a bitmap from rows of "0"/"1"; missing pixels are 0. */
function bitmapFrom(width, height, paint) {
  const bmp = new Bitmap(width, height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) bmp.bits[y * width + x] = paint(x, y);
  return bmp;
}

const index = (name) => PATTERNS.findIndex((p) => p.name === name);

describe("CGA decoding", () => {
  it("reads even scanlines from bank 0 and odd scanlines from bank 8192", () => {
    const mem = new Uint8Array(16384);
    mem[0] = 0x80; // y=0, x=0
    mem[8192 + 80] = 0x01; // y=3, x=7
    const file = join(tmp, "screen.gfx");
    writeFileSync(file, bsave(mem));
    const bmp = readScreenDump(file);
    expect(bmp.width).toBe(640);
    expect(bmp.height).toBe(200);
    expect(bmp.get(0, 0)).toBe(1);
    expect(bmp.get(7, 3)).toBe(1);
    expect(bmp.bits.reduce((a, b) => a + b, 0)).toBe(2);
  });

  it("reads split files and derives the height from their length", () => {
    const even = new Uint8Array(160);
    const odd = new Uint8Array(160);
    even[80] = 0xff; // y=2
    odd[0] = 0x0f; // y=1, x=4..7
    writeFileSync(join(tmp, "a.gx1"), bsave(even));
    writeFileSync(join(tmp, "a.gx2"), bsave(odd));
    const bmp = readSplitDump(join(tmp, "a.gx1"), join(tmp, "a.gx2"));
    expect(bmp.height).toBe(4);
    expect(bmp.get(3, 1)).toBe(0);
    expect(bmp.get(4, 1)).toBe(1);
    expect(bmp.get(0, 2)).toBe(1);
  });

  it("rejects files without a BSAVE header", () => {
    const file = join(tmp, "bad.gfx");
    writeFileSync(file, Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
    expect(() => readScreenDump(file)).toThrow(/BSAVE/);
  });
});

describe("dither detection", () => {
  it("labels a checkerboard area and leaves the surrounding black alone", () => {
    const bmp = bitmapFrom(40, 40, (x, y) => (x >= 10 && x < 30 && y >= 10 && y < 30 ? (x + y) % 2 : 0));
    const labels = labelDither(bmp);
    expect(labels[20 * 40 + 20]).toBe(index("checker"));
    expect(labels[20 * 40 + 21]).toBe(index("checker"));
    expect(labels[2 * 40 + 2]).toBe(NO_PATTERN);
  });

  it("does not label text-sized stripes (like the letter U)", () => {
    // Two 2-pixel wide vertical bars, 7 pixels high: "1100" stripes, but only one character tall.
    const bmp = bitmapFrom(40, 20, (x, y) => (y >= 5 && y < 12 && x >= 8 && x < 24 && x % 4 < 2 ? 1 : 0));
    const labels = labelDither(bmp);
    expect(labels.every((l) => l === NO_PATTERN)).toBe(true);
  });

  it("drops textured areas smaller than minArea", () => {
    const bmp = bitmapFrom(30, 30, (x, y) => (x >= 10 && x < 16 && y >= 10 && y < 16 ? (x + y) % 2 : 0));
    expect(labelDither(bmp, PATTERNS, { minArea: 64 }).some((l) => l !== NO_PATTERN)).toBe(false);
    expect(labelDither(bmp, PATTERNS, { minArea: 4 }).some((l) => l !== NO_PATTERN)).toBe(true);
  });

  it("recognises sparse dots and horizontal stripes", () => {
    const sparse = bitmapFrom(32, 32, (x, y) => ((y % 2 === 0 && x % 4 === 2) || (y % 2 === 1 && x % 4 === 0) ? 1 : 0));
    expect(labelDither(sparse)[16 * 32 + 16]).toBe(index("sparse"));
    const stripes = bitmapFrom(32, 32, (_x, y) => (y % 2 === 0 ? 1 : 0));
    expect(labelDither(stripes)[16 * 32 + 16]).toBe(index("hstripe2"));
  });
});

describe("colorize", () => {
  it("fills textures with one color and uses ink/paper elsewhere", () => {
    const bmp = bitmapFrom(40, 40, (x, y) => (x < 20 ? (x + y) % 2 : x === 30 ? 1 : 0));
    const labels = labelDither(bmp);
    const out = colorize(bmp, labels, PATTERNS, { ink: 15, paper: 0, patterns: { checker: 1 } });
    expect(out[10 * 40 + 5]).toBe(1);
    expect(out[10 * 40 + 6]).toBe(1);
    expect(out[10 * 40 + 30]).toBe(15);
    expect(out[10 * 40 + 35]).toBe(0);
  });

  it("lets later regions override earlier ones", () => {
    const bmp = bitmapFrom(10, 10, () => 1);
    const labels = new Int8Array(100).fill(NO_PATTERN);
    const out = colorize(bmp, labels, PATTERNS, { ink: 7 }, [
      { rect: [0, 0, 9, 9], ink: 4 },
      { rect: [5, 5, 9, 9], ink: 14 },
    ]);
    expect(out[0]).toBe(4);
    expect(out[9 * 10 + 9]).toBe(14);
  });

  it("doubles rows when scaling", () => {
    const out = scaleRows(new Uint8Array([1, 2, 3, 4]), 2, 2, 2);
    expect(Array.from(out)).toEqual([1, 2, 1, 2, 3, 4, 3, 4]);
  });
});

describe("indexed PNG writer", () => {
  it("writes a valid PNG with the given size, palette and pixels", () => {
    const file = join(tmp, "out.png");
    writeIndexedPng(file, 3, 2, new Uint8Array([0, 1, 2, 2, 1, 0]), [0x000000, 0xff0000, 0x00ff00]);
    const png = readFileSync(file);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(png.readUInt32BE(16)).toBe(3); // IHDR width
    expect(png.readUInt32BE(20)).toBe(2); // IHDR height
    expect(png[25]).toBe(3); // indexed color

    const idatStart = png.indexOf("IDAT") + 4;
    const idatLength = png.readUInt32BE(idatStart - 8);
    const raw = inflateSync(png.subarray(idatStart, idatStart + idatLength));
    expect(Array.from(raw)).toEqual([0, 0, 1, 2, 0, 2, 1, 0]);
  });
});
