// Reading CGA 640x200 monochrome screen dumps saved with GW-BASIC's BSAVE.

import { readFileSync } from "node:fs";

export const CGA_WIDTH = 640;
export const CGA_HEIGHT = 200;
const BYTES_PER_LINE = 80;
const ODD_BANK = 8192;
const BSAVE_HEADER = 7;

/** A 1-bit image: one byte (0 or 1) per pixel. */
export class Bitmap {
  constructor(width, height, bits = new Uint8Array(width * height)) {
    this.width = width;
    this.height = height;
    this.bits = bits;
  }

  get(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    return this.bits[y * this.width + x];
  }
}

/** Strip and check the BSAVE header; returns the raw memory bytes. */
function readBsave(path) {
  const data = readFileSync(path);
  if (data[0] !== 0xfd) throw new Error(`${path}: not a BSAVE file`);
  const length = data.readUInt16LE(5);
  return data.subarray(BSAVE_HEADER, BSAVE_HEADER + length);
}

/** Decode a full-screen dump (both banks in one file, like 00K.GFX). */
export function readScreenDump(path) {
  const mem = readBsave(path);
  return decodeBanks(mem, mem.subarray(ODD_BANK), CGA_HEIGHT);
}

/**
 * Decode a split dump: one file BLOADed at offset 0 (even scanlines) and one
 * at offset 8192 (odd scanlines), like 00A.GX1 + 00A.GX2.
 */
export function readSplitDump(evenPath, oddPath) {
  const even = readBsave(evenPath);
  const odd = readBsave(oddPath);
  const lines = Math.min(even.length, odd.length) / BYTES_PER_LINE;
  return decodeBanks(even, odd, Math.floor(lines) * 2);
}

function decodeBanks(even, odd, height) {
  const bmp = new Bitmap(CGA_WIDTH, height);
  for (let y = 0; y < height; y++) {
    const bank = y % 2 === 0 ? even : odd;
    const base = (y >> 1) * BYTES_PER_LINE;
    for (let xb = 0; xb < BYTES_PER_LINE; xb++) {
      const byte = bank[base + xb] ?? 0;
      for (let bit = 0; bit < 8; bit++) {
        bmp.bits[y * CGA_WIDTH + xb * 8 + bit] = (byte >> (7 - bit)) & 1;
      }
    }
  }
  return bmp;
}
