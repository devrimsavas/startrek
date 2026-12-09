/** The 16 standard VGA colors, by palette index. */
export const Color = {
  Black: 0,
  Blue: 1,
  Green: 2,
  Cyan: 3,
  Red: 4,
  Magenta: 5,
  Brown: 6,
  LightGray: 7,
  DarkGray: 8,
  LightBlue: 9,
  LightGreen: 10,
  LightCyan: 11,
  LightRed: 12,
  LightMagenta: 13,
  Yellow: 14,
  White: 15,
} as const;

/** A palette index from 0 to 15. */
export type ColorIndex = number;

/** An RGB color as 0xRRGGBB. */
export type Rgb = number;

/** Default VGA 16-color palette (same values as the EGA/VGA text mode palette). */
export const DEFAULT_PALETTE: readonly Rgb[] = [
  0x000000, // 0  black
  0x0000aa, // 1  blue
  0x00aa00, // 2  green
  0x00aaaa, // 3  cyan
  0xaa0000, // 4  red
  0xaa00aa, // 5  magenta
  0xaa5500, // 6  brown
  0xaaaaaa, // 7  light gray
  0x555555, // 8  dark gray
  0x5555ff, // 9  light blue
  0x55ff55, // 10 light green
  0x55ffff, // 11 light cyan
  0xff5555, // 12 light red
  0xff55ff, // 13 light magenta
  0xffff55, // 14 yellow
  0xffffff, // 15 white
];

export const PALETTE_SIZE = 16;

/** Clamp any number to a valid palette index (0-15). */
export function toColorIndex(value: number): ColorIndex {
  return Math.trunc(value) & 0x0f;
}
