import { chr, Color, VgaScreen, type ColorIndex } from "../screen";

/**
 * A test screen for the VGA layer: palette, full CP437 character set,
 * drawing primitives and an XOR sprite animation.
 * Returns a function that stops the animation.
 */
export function runScreenTest(screen: VgaScreen): () => void {
  screen.color(Color.LightGray, Color.Black);
  screen.cls();

  drawTitle(screen);
  drawPalette(screen);
  drawCharset(screen);
  drawPrimitives(screen);
  drawStatusBar(screen);

  return startSpriteAnimation(screen);
}

function drawTitle(screen: VgaScreen): void {
  screen.printAt(1, 1, " ".repeat(VgaScreen.COLS), Color.White, Color.Blue);
  screen.printAt(1, 3, "RETRO VGA SCREEN TEST", Color.Yellow, Color.Blue);
  screen.printAt(1, 46, "640x480 · 16 colors · 80x30 text", Color.LightCyan, Color.Blue);
}

function drawPalette(screen: VgaScreen): void {
  const cellWidth = VgaScreen.WIDTH / 16; // 40 px = 5 text columns
  for (let i = 0; i < 16; i++) {
    const x = i * cellWidth;
    screen.fillBox(x + 2, 34, x + cellWidth - 3, 60, i);
    screen.box(x + 2, 34, x + cellWidth - 3, 60, Color.DarkGray);
    const label = String(i).padStart(2, " ");
    screen.printAt(5, i * 5 + 2, label, i === 0 ? Color.DarkGray : i);
  }
}

function drawCharset(screen: VgaScreen): void {
  const top = 7;
  const left = 4;
  frame(screen, top - 1, left - 3, top + 17, left + 33, Color.Cyan);
  screen.printAt(top - 1, left + 7, " CP437 CHARSET ", Color.LightCyan);

  for (let i = 0; i < 16; i++) {
    const hex = i.toString(16).toUpperCase();
    screen.printAt(top, left + i * 2, hex, Color.DarkGray);
    screen.printAt(top + 1 + i, left - 2, hex, Color.DarkGray);
  }
  // drawText() instead of print() so "\n" (code 10) shows as a glyph, not a line break.
  for (let code = 0; code < 256; code++) {
    const row = top + 1 + (code >> 4);
    const col = left + (code & 0x0f) * 2;
    const fg = code < 128 ? Color.White : Color.Yellow;
    screen.drawText((col - 1) * 8, (row - 1) * 16, chr(code), fg, Color.Black);
  }
}

function drawPrimitives(screen: VgaScreen): void {
  const l = 312;
  const t = 96;
  const r = 632;
  const b = 368;
  screen.box(l, t, r, b, Color.Cyan);
  screen.drawText(l + 96, t - 8, " PRIMITIVES ", Color.LightCyan, Color.Black);

  // Line fan.
  for (let i = 0; i <= 12; i++) {
    screen.line(l + 10, b - 10, l + 10 + i * 10, t + 20, 1 + (i % 15));
  }

  // Circles and ellipses with different aspect ratios.
  screen.circle(l + 210, t + 60, 40, Color.LightGreen);
  screen.circle(l + 210, t + 60, 40, Color.Green, 0.4);
  screen.circle(l + 210, t + 60, 40, Color.Green, 2.2);
  screen.fillCircle(l + 210, t + 60, 8, Color.Yellow);

  // A closed shape filled with PAINT.
  screen.line(l + 160, b - 20, l + 210, b - 100, Color.LightRed);
  screen.line(l + 210, b - 100, l + 260, b - 20, Color.LightRed);
  screen.line(l + 260, b - 20, l + 160, b - 20, Color.LightRed);
  screen.paint(l + 210, b - 40, Color.Red, Color.LightRed);

  // Filled and outlined boxes.
  screen.fillBox(l + 270, t + 20, l + 310, t + 50, Color.Magenta);
  screen.box(l + 270, t + 60, l + 310, t + 90, Color.LightMagenta);
}

function drawStatusBar(screen: VgaScreen): void {
  frame(screen, 26, 1, 28, 80, Color.Blue);
  screen.printAt(27, 3, "Sprite below moves with PUT ... XOR, like the original intro animation.", Color.LightGray);
  const keys = ["HELP", "NAV", "SRS", "LRS", "PHASR", "TORP", "SHLD", "DMG", "COMP", "EXIT"];
  // Each key gets 8 columns: the number, the label, and one blank column as a gap.
  keys.forEach((name, i) => {
    const col = i * 8 + 1;
    const num = String(i + 1);
    screen.printAt(30, col, num, Color.White, Color.Black);
    screen.printAt(30, col + num.length, name.padEnd(7 - num.length, " "), Color.Black, Color.Cyan);
  });
}

/** Draw a double-line box with CP437 box-drawing characters (text coordinates, 1-based). */
function frame(screen: VgaScreen, top: number, left: number, bottom: number, right: number, fg: ColorIndex): void {
  const inner = right - left - 1;
  screen.printAt(top, left, "╔" + "═".repeat(inner) + "╗", fg);
  for (let row = top + 1; row < bottom; row++) {
    screen.printAt(row, left, "║", fg);
    screen.printAt(row, right, "║", fg);
  }
  screen.printAt(bottom, left, "╚" + "═".repeat(inner) + "╝", fg);
}

const SHIP = VgaScreen.spriteFromRows([
  "000000bb00000000",
  "00000bbbb0000000",
  "0000bb99bb000000",
  "bbbbbbbbbbbbbbb0",
  "0bbbb9999bbbbbbe",
  "bbbbbbbbbbbbbbb0",
  "0000bb99bb000000",
  "00000bbbb0000000",
  "000000bb00000000",
]);

function startSpriteAnimation(screen: VgaScreen): () => void {
  const y = 448;
  const minX = 16;
  const maxX = VgaScreen.WIDTH - SHIP.width - 16;
  let x = minX;
  let dir = 1;
  screen.putImage(x, y, SHIP, "xor");

  const timer = setInterval(() => {
    screen.putImage(x, y, SHIP, "xor"); // erase
    x += dir * 4;
    if (x >= maxX || x <= minX) dir = -dir;
    screen.putImage(x, y, SHIP, "xor"); // draw
  }, 30);

  return () => clearInterval(timer);
}
