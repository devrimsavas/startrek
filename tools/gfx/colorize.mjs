// Turns a 1-bit image plus dither labels into a 16-color VGA image.

import { NO_PATTERN } from "./dither.mjs";

/**
 * @typedef {object} Scheme
 * @property {number} [ink]    color for lit pixels that are not part of a texture
 * @property {number} [paper]  color for unlit pixels that are not part of a texture
 * @property {Record<string, number>} [patterns] color for each texture, by pattern name
 *
 * @typedef {object} Region
 * @property {[number, number, number, number]} rect x1, y1, x2, y2 in source (CGA) pixels, inclusive
 *
 * @typedef {Scheme & Region} RegionScheme
 */

/**
 * Color every pixel: textures become one solid color, everything else uses
 * ink/paper. Regions are applied in order; a later region overrides earlier ones.
 *
 * @param {import("./cga.mjs").Bitmap} bmp
 * @param {Int8Array} labels from labelDither()
 * @param {{name: string}[]} patterns the pattern list used for labelling
 * @param {Scheme} base
 * @param {RegionScheme[]} regions
 * @returns {Uint8Array} palette index per pixel (same size as bmp)
 */
export function colorize(bmp, labels, patterns, base, regions = []) {
  const { width: W, height: H } = bmp;
  const out = new Uint8Array(W * H);
  const resolved = resolveScheme(base);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let scheme = resolved;
      for (const region of regions) {
        const [x1, y1, x2, y2] = region.rect;
        if (x >= x1 && x <= x2 && y >= y1 && y <= y2) scheme = mergeScheme(scheme, region);
      }
      const i = y * W + x;
      const label = labels[i];
      if (label !== NO_PATTERN) {
        const name = patterns[label].name;
        out[i] = scheme.patterns[name] ?? (bmp.bits[i] ? scheme.ink : scheme.paper);
      } else {
        out[i] = bmp.bits[i] ? scheme.ink : scheme.paper;
      }
    }
  }
  return out;
}

function resolveScheme(s) {
  return { ink: s.ink ?? 15, paper: s.paper ?? 0, patterns: { ...(s.patterns ?? {}) } };
}

function mergeScheme(a, b) {
  return {
    ink: b.ink ?? a.ink,
    paper: b.paper ?? a.paper,
    patterns: { ...a.patterns, ...(b.patterns ?? {}) },
  };
}

/** Repeat every row `factor` times (CGA 640x200 -> 640x400 keeps square-ish pixels). */
export function scaleRows(indices, width, height, factor) {
  const out = new Uint8Array(width * height * factor);
  for (let y = 0; y < height; y++) {
    const row = indices.subarray(y * width, (y + 1) * width);
    for (let k = 0; k < factor; k++) out.set(row, (y * factor + k) * width);
  }
  return out;
}
