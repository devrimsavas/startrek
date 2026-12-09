import { DEFAULT_PALETTE, type Rgb } from "../screen/palette";
import type { Sprite } from "../screen/vgaScreen";
import { GFX, type GfxName } from "./gfxList";

export { GFX, type GfxName };

/**
 * Convert RGBA pixels to VGA palette indices. Exact palette colors map
 * directly; anything else (e.g. an image edited in a paint program) maps to
 * the nearest palette color.
 */
export function rgbaToIndices(rgba: Uint8ClampedArray | Uint8Array, palette: readonly Rgb[] = DEFAULT_PALETTE): Uint8Array {
  const exact = new Map<number, number>();
  palette.forEach((rgb, i) => {
    if (!exact.has(rgb)) exact.set(rgb, i);
  });

  const count = rgba.length / 4;
  const out = new Uint8Array(count);
  for (let p = 0; p < count; p++) {
    const r = rgba[p * 4] ?? 0;
    const g = rgba[p * 4 + 1] ?? 0;
    const b = rgba[p * 4 + 2] ?? 0;
    const rgb = (r << 16) | (g << 8) | b;
    out[p] = exact.get(rgb) ?? nearestColor(r, g, b, palette);
  }
  return out;
}

function nearestColor(r: number, g: number, b: number, palette: readonly Rgb[]): number {
  let best = 0;
  let bestDist = Infinity;
  palette.forEach((rgb, i) => {
    const dr = ((rgb >> 16) & 0xff) - r;
    const dg = ((rgb >> 8) & 0xff) - g;
    const db = (rgb & 0xff) - b;
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  });
  return best;
}

const cache = new Map<GfxName, Promise<Sprite>>();

/** Load a converted image from public/gfx as a sprite. Each image is fetched only once. */
export function loadGfx(name: GfxName): Promise<Sprite> {
  let promise = cache.get(name);
  if (!promise) {
    promise = fetchSprite(name);
    cache.set(name, promise);
    promise.catch(() => cache.delete(name));
  }
  return promise;
}

/** Load several images in parallel. */
export function preloadGfx(names: readonly GfxName[]): Promise<Sprite[]> {
  return Promise.all(names.map(loadGfx));
}

async function fetchSprite(name: GfxName): Promise<Sprite> {
  const url = `${import.meta.env.BASE_URL}gfx/${name}.png`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}: ${response.status}`);
  const bitmap = await createImageBitmap(await response.blob());

  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D canvas is not supported in this browser");
  ctx.drawImage(bitmap, 0, 0);
  const { width, height } = bitmap;
  const { data } = ctx.getImageData(0, 0, width, height);
  bitmap.close();

  const expected = GFX[name];
  if (width !== expected.width || height !== expected.height) {
    throw new Error(`${url} is ${width}x${height}, expected ${expected.width}x${expected.height}`);
  }
  return { width, height, pixels: rgbaToIndices(data) };
}
