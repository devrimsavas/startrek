// Finds dither textures in a 1-bit image.
//
// The original artist faked gray shades on a 1-bit CGA screen with repeating
// pixel patterns (checkerboards, stripes, sparse dots). This module labels
// every pixel that belongs to such a texture, so the converter can replace the
// texture with one solid VGA color.

/**
 * Known dither textures. Each tile repeats across the texture; "1" is a lit pixel.
 * The order is the priority when two textures could match the same pixel.
 *
 * `window` is the [width, height] of the area that must match exactly before
 * pixels are labelled. Stripe patterns use windows larger than one 8x8 text
 * character, because letters like "U" and "H" are made of stripes too.
 */
export const PATTERNS = [
  { name: "checker", tile: ["10", "01"], window: [4, 4] },
  { name: "sparse", tile: ["0010", "1000"], window: [8, 4] },
  { name: "hstripe2", tile: ["1", "0"], window: [10, 6] },
  { name: "vstripe2", tile: ["10"], window: [6, 10] },
  { name: "vstripe4thick", tile: ["1100"], window: [8, 10] },
  { name: "hstripe4", tile: ["1", "0", "0", "0"], window: [10, 8] },
  { name: "vstripe4", tile: ["1000"], window: [8, 10] },
];

export const NO_PATTERN = -1;

function tileBit(pattern, x, y) {
  const rows = pattern.tile;
  const row = rows[((y % rows.length) + rows.length) % rows.length];
  return row.charCodeAt(((x % row.length) + row.length) % row.length) === 49 ? 1 : 0;
}

/**
 * Label each pixel with the index of the dither pattern it belongs to.
 *
 * A pixel is labelled when a window around it (the pattern's `window` size)
 * matches the pattern exactly. Afterwards labels grow
 * into neighbouring pixels that still fit the same pattern, which fills in the
 * edges of textured areas.
 *
 * @param {import("./cga.mjs").Bitmap} bmp
 * @param {{growSteps?: number, minArea?: number}} [options]
 * @returns {Int8Array} pattern index per pixel, or NO_PATTERN
 */
export function labelDither(bmp, patterns = PATTERNS, { growSteps = 1, minArea = 64 } = {}) {
  const { width: W, height: H } = bmp;
  const labels = new Int8Array(W * H).fill(NO_PATTERN);
  // Phase of the matched tile, as an offset added to (x, y) before lookup.
  const phaseX = new Uint8Array(W * H);
  const phaseY = new Uint8Array(W * H);

  patterns.forEach((pattern, p) => {
    const tw = pattern.tile[0].length;
    const th = pattern.tile.length;
    const [ww, wh] = pattern.window;

    for (let py = 0; py < th; py++) {
      for (let px = 0; px < tw; px++) {
        for (let y0 = 0; y0 + wh <= H; y0++) {
          for (let x0 = 0; x0 + ww <= W; x0++) {
            if (!windowMatches(bmp, pattern, x0, y0, ww, wh, px, py)) continue;
            for (let y = y0; y < y0 + wh; y++) {
              for (let x = x0; x < x0 + ww; x++) {
                const i = y * W + x;
                if (labels[i] !== NO_PATTERN) continue;
                labels[i] = p;
                phaseX[i] = px;
                phaseY[i] = py;
              }
            }
          }
        }
      }
    }
  });

  for (let step = 0; step < growSteps; step++) {
    grow(bmp, patterns, labels, phaseX, phaseY);
  }
  removeSmallAreas(labels, W, H, minArea);
  return labels;
}

/**
 * Real textures cover large areas. Small labelled islands are usually parts of
 * letters or line art that happen to look like a texture, so they are unlabelled.
 */
function removeSmallAreas(labels, W, H, minArea) {
  const seen = new Uint8Array(W * H);
  const stack = [];
  const area = [];
  for (let start = 0; start < labels.length; start++) {
    if (seen[start] || labels[start] === NO_PATTERN) continue;
    const label = labels[start];
    stack.push(start);
    seen[start] = 1;
    area.length = 0;
    while (stack.length > 0) {
      const i = stack.pop();
      area.push(i);
      const x = i % W;
      const neighbours = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W];
      for (const n of neighbours) {
        if (n < 0 || n >= labels.length || seen[n] || labels[n] !== label) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
    if (area.length < minArea) for (const i of area) labels[i] = NO_PATTERN;
  }
}

function windowMatches(bmp, pattern, x0, y0, ww, wh, px, py) {
  const W = bmp.width;
  for (let y = y0; y < y0 + wh; y++) {
    for (let x = x0; x < x0 + ww; x++) {
      if (bmp.bits[y * W + x] !== tileBit(pattern, x + px, y + py)) return false;
    }
  }
  return true;
}

function grow(bmp, patterns, labels, phaseX, phaseY) {
  const { width: W, height: H } = bmp;
  const updates = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (labels[i] !== NO_PATTERN) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const n = ny * W + nx;
        const p = labels[n];
        if (p === NO_PATTERN) continue;
        if (bmp.bits[i] === tileBit(patterns[p], x + phaseX[n], y + phaseY[n])) {
          updates.push(i, p, phaseX[n], phaseY[n]);
          break;
        }
      }
    }
  }
  for (let k = 0; k < updates.length; k += 4) {
    const i = updates[k];
    labels[i] = updates[k + 1];
    phaseX[i] = updates[k + 2];
    phaseY[i] = updates[k + 3];
  }
}
