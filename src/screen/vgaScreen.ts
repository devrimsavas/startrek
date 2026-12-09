import { encodeCp437 } from "./cp437";
import { FONT_8X16, GLYPH_HEIGHT, GLYPH_WIDTH } from "./font8x16";
import { Color, DEFAULT_PALETTE, PALETTE_SIZE, toColorIndex, type ColorIndex, type Rgb } from "./palette";

/** A rectangular block of palette indices, like an array filled by GW-BASIC's GET. */
export interface Sprite {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

/** How PUT combines a sprite with the screen (same modes as GW-BASIC). */
export type PutMode = "pset" | "preset" | "and" | "or" | "xor";

/**
 * A 640x480, 16-color VGA screen (like VGA mode 12h).
 *
 * This class only holds pixels and drawing state; it knows nothing about the
 * DOM. A presenter (see canvasPresenter.ts) copies it to a canvas. That keeps
 * all drawing logic testable without a browser.
 *
 * Text uses an 80x30 grid of 8x16 cells. Like GW-BASIC's LOCATE, text rows and
 * columns are 1-based. Pixel coordinates are 0-based, with (0,0) at top left.
 */
export class VgaScreen {
  static readonly WIDTH = 640;
  static readonly HEIGHT = 480;
  static readonly COLS = VgaScreen.WIDTH / GLYPH_WIDTH; // 80
  static readonly ROWS = VgaScreen.HEIGHT / GLYPH_HEIGHT; // 30

  /** One palette index per pixel, row by row. */
  readonly pixels = new Uint8Array(VgaScreen.WIDTH * VgaScreen.HEIGHT);

  private readonly palette: Rgb[] = [...DEFAULT_PALETTE];
  private fg: ColorIndex = Color.LightGray;
  private bg: ColorIndex = Color.Black;
  private cursorRow = 1;
  private cursorCol = 1;
  private changeCount = 0;

  /** Increases on every change to pixels or palette. Presenters use it to skip redundant redraws. */
  get version(): number {
    return this.changeCount;
  }

  // ---------------------------------------------------------------- palette

  getPalette(): readonly Rgb[] {
    return this.palette;
  }

  /** Change one palette entry, like GW-BASIC's PALETTE statement. */
  setPaletteColor(index: ColorIndex, rgb: Rgb): void {
    this.palette[toColorIndex(index)] = rgb & 0xffffff;
    this.touch();
  }

  resetPalette(): void {
    for (let i = 0; i < PALETTE_SIZE; i++) this.palette[i] = DEFAULT_PALETTE[i] ?? 0;
    this.touch();
  }

  // ------------------------------------------------------------------- text

  /** Set the text colors, like GW-BASIC's COLOR fg, bg. */
  color(fg: ColorIndex, bg: ColorIndex = this.bg): void {
    this.fg = toColorIndex(fg);
    this.bg = toColorIndex(bg);
  }

  get foreground(): ColorIndex {
    return this.fg;
  }

  get background(): ColorIndex {
    return this.bg;
  }

  /** Clear the whole screen to a color (the text background by default) and home the cursor. */
  cls(fill: ColorIndex = this.bg): void {
    this.pixels.fill(toColorIndex(fill));
    this.cursorRow = 1;
    this.cursorCol = 1;
    this.touch();
  }

  /** Move the text cursor, like GW-BASIC's LOCATE row, col (both 1-based). */
  locate(row: number, col: number = this.cursorCol): void {
    this.cursorRow = clamp(Math.trunc(row), 1, VgaScreen.ROWS);
    this.cursorCol = clamp(Math.trunc(col), 1, VgaScreen.COLS);
  }

  /** Current text cursor position (1-based). */
  get cursor(): { row: number; col: number } {
    return { row: this.cursorRow, col: this.cursorCol };
  }

  /**
   * Print text at the cursor with the current colors and move the cursor.
   * Like GW-BASIC's PRINT with a trailing semicolon: no newline is added.
   * "\n" starts a new line; text wraps at column 80 and scrolls at the bottom.
   */
  print(text: string): void {
    const codes = encodeCp437(text);
    let i = 0;
    for (const char of text) {
      const code = codes[i++] ?? 0;
      if (char === "\n") {
        this.newline();
        continue;
      }
      this.drawGlyph(
        (this.cursorCol - 1) * GLYPH_WIDTH,
        (this.cursorRow - 1) * GLYPH_HEIGHT,
        code,
        this.fg,
        this.bg,
      );
      this.cursorCol++;
      if (this.cursorCol > VgaScreen.COLS) this.newline();
    }
    this.touch();
  }

  /** Print text followed by a newline, like GW-BASIC's PRINT without a semicolon. */
  println(text = ""): void {
    this.print(text + "\n");
  }

  /** Print at a position without changing the current colors. */
  printAt(row: number, col: number, text: string, fg: ColorIndex = this.fg, bg: ColorIndex = this.bg): void {
    const savedFg = this.fg;
    const savedBg = this.bg;
    this.locate(row, col);
    this.color(fg, bg);
    this.print(text);
    this.color(savedFg, savedBg);
  }

  /**
   * Draw text at any pixel position. Unlike print(), this does not use or move
   * the cursor and does not wrap. Pass bg = null to draw over existing pixels.
   */
  drawText(x: number, y: number, text: string, fg: ColorIndex, bg: ColorIndex | null = null): void {
    let px = Math.trunc(x);
    for (const code of encodeCp437(text)) {
      this.drawGlyph(px, Math.trunc(y), code, toColorIndex(fg), bg === null ? null : toColorIndex(bg));
      px += GLYPH_WIDTH;
    }
    this.touch();
  }

  /** Scroll the whole screen up by a number of text rows, filling the gap with the background color. */
  scrollUp(rows = 1): void {
    const lines = clamp(Math.trunc(rows), 0, VgaScreen.ROWS) * GLYPH_HEIGHT;
    if (lines === 0) return;
    const offset = lines * VgaScreen.WIDTH;
    this.pixels.copyWithin(0, offset);
    this.pixels.fill(this.bg, this.pixels.length - offset);
    this.touch();
  }

  // --------------------------------------------------------------- graphics

  /** Set one pixel, like GW-BASIC's PSET. Off-screen pixels are ignored. */
  pset(x: number, y: number, color: ColorIndex): void {
    this.plot(Math.trunc(x), Math.trunc(y), toColorIndex(color));
    this.touch();
  }

  /** Read one pixel, like GW-BASIC's POINT. Returns -1 when off-screen. */
  point(x: number, y: number): number {
    const px = Math.trunc(x);
    const py = Math.trunc(y);
    if (!inBounds(px, py)) return -1;
    return this.pixels[py * VgaScreen.WIDTH + px] ?? -1;
  }

  /** Draw a line, like GW-BASIC's LINE (x1,y1)-(x2,y2),c. */
  line(x1: number, y1: number, x2: number, y2: number, color: ColorIndex): void {
    this.rawLine(Math.trunc(x1), Math.trunc(y1), Math.trunc(x2), Math.trunc(y2), toColorIndex(color));
    this.touch();
  }

  /** Draw a rectangle outline, like GW-BASIC's LINE ...,c,B. */
  box(x1: number, y1: number, x2: number, y2: number, color: ColorIndex): void {
    const c = toColorIndex(color);
    const [l, t, r, b] = normalizeRect(x1, y1, x2, y2);
    this.hline(l, r, t, c);
    this.hline(l, r, b, c);
    this.vline(l, t, b, c);
    this.vline(r, t, b, c);
    this.touch();
  }

  /** Draw a filled rectangle, like GW-BASIC's LINE ...,c,BF. */
  fillBox(x1: number, y1: number, x2: number, y2: number, color: ColorIndex): void {
    const c = toColorIndex(color);
    const [l, t, r, b] = normalizeRect(x1, y1, x2, y2);
    for (let y = t; y <= b; y++) this.hline(l, r, y, c);
    this.touch();
  }

  /**
   * Draw a circle or ellipse outline, like GW-BASIC's CIRCLE (x,y),r,c,,,aspect.
   * With aspect < 1 the radius is horizontal and the height is radius * aspect;
   * with aspect > 1 the radius is vertical and the width is radius / aspect.
   */
  circle(cx: number, cy: number, radius: number, color: ColorIndex, aspect = 1): void {
    const [rx, ry] = ellipseRadii(radius, aspect);
    const c = toColorIndex(color);
    const x0 = Math.trunc(cx);
    const y0 = Math.trunc(cy);
    forEachEllipseStep(rx, ry, (dx, dy) => {
      this.plot(x0 + dx, y0 + dy, c);
      this.plot(x0 - dx, y0 + dy, c);
      this.plot(x0 + dx, y0 - dy, c);
      this.plot(x0 - dx, y0 - dy, c);
    });
    this.touch();
  }

  /** Draw a filled circle or ellipse. Aspect works the same way as in circle(). */
  fillCircle(cx: number, cy: number, radius: number, color: ColorIndex, aspect = 1): void {
    const [rx, ry] = ellipseRadii(radius, aspect);
    const c = toColorIndex(color);
    const x0 = Math.trunc(cx);
    const y0 = Math.trunc(cy);
    forEachEllipseStep(rx, ry, (dx, dy) => {
      this.hline(x0 - dx, x0 + dx, y0 + dy, c);
      this.hline(x0 - dx, x0 + dx, y0 - dy, c);
    });
    this.touch();
  }

  /**
   * Flood fill, like GW-BASIC's PAINT (x,y),fill,border.
   * Fills outward from (x,y) until it reaches pixels of the border color.
   * When border is omitted it equals the fill color.
   */
  paint(x: number, y: number, fill: ColorIndex, border: ColorIndex = fill): void {
    const sx = Math.trunc(x);
    const sy = Math.trunc(y);
    const f = toColorIndex(fill);
    const edge = toColorIndex(border);
    const W = VgaScreen.WIDTH;
    if (!inBounds(sx, sy) || this.pixels[sy * W + sx] === edge) return;

    const visited = new Uint8Array(this.pixels.length);
    const canFill = (px: number, py: number): boolean => {
      const i = py * W + px;
      return visited[i] === 0 && this.pixels[i] !== edge;
    };

    const stack: number[] = [sx, sy];
    while (stack.length > 0) {
      const py = stack.pop() as number;
      const px = stack.pop() as number;
      if (!canFill(px, py)) continue;

      // Extend the run left and right as far as possible.
      let left = px;
      while (left > 0 && canFill(left - 1, py)) left--;
      let right = px;
      while (right < W - 1 && canFill(right + 1, py)) right++;

      for (let i = left; i <= right; i++) {
        const idx = py * W + i;
        this.pixels[idx] = f;
        visited[idx] = 1;
      }

      // Queue the start of every fillable run directly above and below.
      for (const ny of [py - 1, py + 1]) {
        if (ny < 0 || ny >= VgaScreen.HEIGHT) continue;
        let inRun = false;
        for (let i = left; i <= right; i++) {
          if (canFill(i, ny)) {
            if (!inRun) {
              stack.push(i, ny);
              inRun = true;
            }
          } else {
            inRun = false;
          }
        }
      }
    }
    this.touch();
  }

  /** Copy a screen rectangle into a sprite, like GW-BASIC's GET (x1,y1)-(x2,y2),array. */
  getImage(x1: number, y1: number, x2: number, y2: number): Sprite {
    const [l, t, r, b] = normalizeRect(x1, y1, x2, y2);
    const width = r - l + 1;
    const height = b - t + 1;
    const pixels = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const value = this.point(l + x, t + y);
        pixels[y * width + x] = value < 0 ? 0 : value;
      }
    }
    return { width, height, pixels };
  }

  /**
   * Draw a sprite with its top-left corner at (x,y), like GW-BASIC's PUT.
   * "xor" twice at the same spot restores the original pixels, which is how
   * the original game animated its sprites.
   */
  putImage(x: number, y: number, sprite: Sprite, mode: PutMode = "xor"): void {
    const ox = Math.trunc(x);
    const oy = Math.trunc(y);
    const W = VgaScreen.WIDTH;
    for (let sy = 0; sy < sprite.height; sy++) {
      const py = oy + sy;
      if (py < 0 || py >= VgaScreen.HEIGHT) continue;
      for (let sx = 0; sx < sprite.width; sx++) {
        const px = ox + sx;
        if (px < 0 || px >= W) continue;
        const src = sprite.pixels[sy * sprite.width + sx] ?? 0;
        const idx = py * W + px;
        const dst = this.pixels[idx] ?? 0;
        this.pixels[idx] = combine(src, dst, mode);
      }
    }
    this.touch();
  }

  /** Create a sprite from rows of hex digits (0-f per pixel). Handy for small hand-drawn sprites. */
  static spriteFromRows(rows: readonly string[]): Sprite {
    const height = rows.length;
    const width = Math.max(0, ...rows.map((r) => r.length));
    const pixels = new Uint8Array(width * height);
    rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const digit = Number.parseInt(row.charAt(x), 16);
        pixels[y * width + x] = Number.isNaN(digit) ? 0 : digit;
      }
    });
    return { width, height, pixels };
  }

  // ---------------------------------------------------------------- helpers

  private touch(): void {
    this.changeCount++;
  }

  private newline(): void {
    this.cursorCol = 1;
    this.cursorRow++;
    if (this.cursorRow > VgaScreen.ROWS) {
      this.scrollUp(1);
      this.cursorRow = VgaScreen.ROWS;
    }
  }

  private plot(x: number, y: number, c: number): void {
    if (inBounds(x, y)) this.pixels[y * VgaScreen.WIDTH + x] = c;
  }

  private hline(x1: number, x2: number, y: number, c: number): void {
    if (y < 0 || y >= VgaScreen.HEIGHT) return;
    const l = Math.max(0, Math.min(x1, x2));
    const r = Math.min(VgaScreen.WIDTH - 1, Math.max(x1, x2));
    if (l > r) return;
    const row = y * VgaScreen.WIDTH;
    this.pixels.fill(c, row + l, row + r + 1);
  }

  private vline(x: number, y1: number, y2: number, c: number): void {
    if (x < 0 || x >= VgaScreen.WIDTH) return;
    const t = Math.max(0, Math.min(y1, y2));
    const b = Math.min(VgaScreen.HEIGHT - 1, Math.max(y1, y2));
    for (let y = t; y <= b; y++) this.pixels[y * VgaScreen.WIDTH + x] = c;
  }

  /** Clip the line to the screen, then draw it with Bresenham. */
  private rawLine(ax: number, ay: number, bx: number, by: number, c: number): void {
    const clipped = clipLine(ax, ay, bx, by);
    if (!clipped) return;
    const [x1, y1, x2, y2] = clipped;
    const dx = Math.abs(x2 - x1);
    const dy = -Math.abs(y2 - y1);
    const stepX = x1 < x2 ? 1 : -1;
    const stepY = y1 < y2 ? 1 : -1;
    let err = dx + dy;
    let x = x1;
    let y = y1;
    for (;;) {
      this.plot(x, y, c);
      if (x === x2 && y === y2) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += stepX;
      }
      if (e2 <= dx) {
        err += dx;
        y += stepY;
      }
    }
  }

  /** Draw one 8x16 glyph at a pixel position. bg = null leaves unset pixels untouched. */
  private drawGlyph(x: number, y: number, code: number, fg: number, bg: number | null): void {
    const base = (code & 0xff) * GLYPH_HEIGHT;
    for (let row = 0; row < GLYPH_HEIGHT; row++) {
      const bits = FONT_8X16[base + row] ?? 0;
      for (let col = 0; col < GLYPH_WIDTH; col++) {
        const on = (bits & (0x80 >> col)) !== 0;
        if (on) this.plot(x + col, y + row, fg);
        else if (bg !== null) this.plot(x + col, y + row, bg);
      }
    }
  }
}

// -------------------------------------------------------------- module helpers

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < VgaScreen.WIDTH && y < VgaScreen.HEIGHT;
}

function normalizeRect(x1: number, y1: number, x2: number, y2: number): [number, number, number, number] {
  const ax = Math.trunc(x1);
  const ay = Math.trunc(y1);
  const bx = Math.trunc(x2);
  const by = Math.trunc(y2);
  return [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
}

/**
 * Liang-Barsky line clipping against the screen rectangle.
 * Returns the visible part of the line, or null when nothing is visible.
 */
function clipLine(x1: number, y1: number, x2: number, y2: number): [number, number, number, number] | null {
  const maxX = VgaScreen.WIDTH - 1;
  const maxY = VgaScreen.HEIGHT - 1;
  if (inBounds(x1, y1) && inBounds(x2, y2)) return [x1, y1, x2, y2];

  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;
  const edges: [number, number][] = [
    [-dx, x1], // left
    [dx, maxX - x1], // right
    [-dy, y1], // top
    [dy, maxY - y1], // bottom
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null; // parallel and outside
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return [
    Math.round(x1 + t0 * dx),
    Math.round(y1 + t0 * dy),
    Math.round(x1 + t1 * dx),
    Math.round(y1 + t1 * dy),
  ];
}

function combine(src: number, dst: number, mode: PutMode): number {
  switch (mode) {
    case "pset":
      return src;
    case "preset":
      return ~src & 0x0f;
    case "and":
      return src & dst;
    case "or":
      return src | dst;
    case "xor":
      return src ^ dst;
  }
}

function ellipseRadii(radius: number, aspect: number): [number, number] {
  const r = Math.max(0, radius);
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  if (a <= 1) return [Math.round(r), Math.round(r * a)];
  return [Math.round(r / a), Math.round(r)];
}

/**
 * Midpoint ellipse algorithm. Calls visit(dx, dy) for every point of one
 * quadrant; callers mirror the point into the other three quadrants.
 */
function forEachEllipseStep(rx: number, ry: number, visit: (dx: number, dy: number) => void): void {
  if (rx === 0 || ry === 0) {
    for (let dx = 0; dx <= rx; dx++) visit(dx, 0);
    for (let dy = 0; dy <= ry; dy++) visit(0, dy);
    return;
  }
  const rx2 = rx * rx;
  const ry2 = ry * ry;
  let x = 0;
  let y = ry;
  let px = 0;
  let py = 2 * rx2 * y;

  // Region 1: slope magnitude below 1.
  let p = ry2 - rx2 * ry + 0.25 * rx2;
  while (px < py) {
    visit(x, y);
    x++;
    px += 2 * ry2;
    if (p < 0) {
      p += ry2 + px;
    } else {
      y--;
      py -= 2 * rx2;
      p += ry2 + px - py;
    }
  }

  // Region 2: slope magnitude 1 or more.
  p = ry2 * (x + 0.5) * (x + 0.5) + rx2 * (y - 1) * (y - 1) - rx2 * ry2;
  while (y >= 0) {
    visit(x, y);
    y--;
    py -= 2 * rx2;
    if (p > 0) {
      p += rx2 - py;
    } else {
      x++;
      px += 2 * ry2;
      p += rx2 - py + px;
    }
  }
}
