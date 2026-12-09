import { chr, Color, VgaScreen, type ColorIndex, type Sprite } from "../screen";
import type { Cell, Condition, Coord, GameState } from "../game";

/**
 * The original drew on a 640x200 CGA screen. Converted images are 640x400,
 * so every original y coordinate is doubled. Text rows are the same.
 */
export const Y = (y: number): number => y * 2;

/** Fill an original CGA rectangle (LINE (x1,y1)-(x2,y2),c,BF). */
export function cgaFill(screen: VgaScreen, x1: number, y1: number, x2: number, y2: number, color: ColorIndex): void {
  screen.fillBox(x1, Y(y1), x2, Y(y2) + 1, color);
}

/** The main viewer area, (85,8)-(536,70) in original coordinates. */
const VIEWER = { x1: 85, y1: 8, x2: 536, y2: 70 } as const;

export type ViewerPicture = "a" | "b" | "c" | "d" | "e" | "f" | "g" | "h" | "i" | "j";

export interface BridgeSprites {
  bridge: Sprite;
  viewers: Record<ViewerPicture, Sprite>;
}

/** What each sector looks like on the short range scan. */
const CELL_TEXT: Record<Exclude<Cell, "empty">, { text: string; color: ColorIndex }> = {
  ship: { text: "=-@", color: Color.LightCyan },
  enemy: { text: "*-]", color: Color.LightRed },
  starbase: { text: "<+>", color: Color.LightGreen },
  star: { text: ` ${chr(15)} `, color: Color.Yellow },
  planet: { text: " * ", color: Color.Brown },
};

export const TORPEDO_TEXT = { player: `${chr(196)}${chr(236)}${chr(196)}`, enemy: ` ${chr(249)} ` } as const;

/** Text row and column of the short range scan (LOCATE 16..23, 4). */
export const MAP_ROW = 16;
export const MAP_COL = 4;

/**
 * Everything drawn on the bridge picture: the main viewer, the short range
 * scan, the alert lights and the message panel.
 */
export class Bridge {
  private readonly combadge: Sprite;
  private ledStep = 0;
  private flip = 0;

  constructor(
    private readonly screen: VgaScreen,
    private readonly sprites: BridgeSprites,
  ) {
    // GET (232,104)-(631,183),CM: the picture in the side panel, used as a resting image.
    screen.putImage(0, 0, sprites.bridge, "pset");
    this.combadge = screen.getImage(232, Y(104), 631, Y(183) + 1);
  }

  /** Draw the whole bridge (BLOAD "00K.GFX"). */
  drawBase(): void {
    this.screen.putImage(0, 0, this.sprites.bridge, "pset");
  }

  // ------------------------------------------------------------- viewer

  /** Line 310: clear the main viewer. */
  clearViewer(): void {
    cgaFill(this.screen, VIEWER.x1, VIEWER.y1, VIEWER.x2, VIEWER.y2, Color.Black);
  }

  /** Lines 10980-11020: a field of stars on the viewer. */
  stars(): void {
    this.clearViewer();
    const count = Math.floor(Math.random() * 20 + 50);
    for (let i = 0; i < count; i++) {
      const x = Math.floor(Math.random() * 450 + 86);
      const y = Y(Math.floor(Math.random() * 62 + 8));
      this.screen.pset(x, y, Math.random() < 0.2 ? Color.LightCyan : Color.White);
    }
  }

  /** Lines 11030-11050: show a picture on the viewer (BLOAD 00x.GX1/GX2). */
  showPicture(picture: ViewerPicture): void {
    this.screen.putImage(0, 0, this.sprites.viewers[picture], "pset");
    this.sideLights(true);
  }

  /** The two small lights beside the viewer (LINE (16,32)-(23,55)). */
  sideLights(on: boolean): void {
    const c = on ? Color.LightRed : Color.Black;
    cgaFill(this.screen, 16, 32, 23, 55, c);
    cgaFill(this.screen, 600, 32, 607, 55, c);
  }

  /** One frame of the warp streaks (lines 11100-11180). */
  warpFrame(velocity: number): void {
    this.clearViewer();
    const streaks = 4 + Math.floor(velocity);
    for (let i = 0; i < streaks; i++) {
      const x = Math.floor(Math.random() * 20 + 300);
      const y = Y(38 + Math.floor(Math.random() * 2));
      const x2 = Math.floor(Math.random() * 451 + 85);
      const y2 = Y(Math.floor(Math.random() * 2) * 61 + 9);
      const t0 = Math.random() * 0.5;
      const t1 = Math.min(1, t0 + 0.15 + velocity * 0.03);
      this.screen.line(x + (x2 - x) * t0, y + (y2 - y) * t0, x + (x2 - x) * t1, y + (y2 - y) * t1, Color.White);
    }
  }

  /** One frame of the impulse effect (lines 11190-11260): lines spreading from the centre. */
  impulseFrame(progress: number): void {
    this.clearViewer();
    for (let i = 0; i < 12; i++) {
      const x1 = Math.floor(Math.random() * 420 + 100);
      const spread = progress * 30;
      const y = Y(39) + (Math.random() < 0.5 ? -1 : 1) * spread * 2;
      const len = progress * 0.05 * 30;
      const x = 309 + ((x1 - 309) * progress);
      this.screen.line(x - len, y, x + len, y, Color.White);
    }
  }

  /** One frame of an explosion on the viewer (lines 11340-11390). */
  explosionFrame(at: "enemy" | "starbase"): void {
    const x = at === "starbase" ? Math.floor(Math.random() * 200 + 220) : Math.floor(Math.random() * 266 + 240);
    const y = Y(at === "starbase" ? Math.floor(Math.random() * 30 + 25) : Math.floor(Math.random() * 15 + 32));
    const r = Math.floor(Math.random() * 20 + 10);
    const colors = [Color.Yellow, Color.LightRed, Color.White, Color.Brown];
    this.screen.fillCircle(x, y, r, colors[Math.floor(Math.random() * colors.length)] ?? Color.White, 1);
    this.screen.circle(x, y, Math.floor(Math.random() * 20 + 10), Color.Black);
  }

  /** Line 11080: the viewer flashes. */
  flashViewer(on: boolean): void {
    cgaFill(this.screen, VIEWER.x1, VIEWER.y1, VIEWER.x2, VIEWER.y2, on ? Color.White : Color.Black);
  }

  // ------------------------------------------------------- side panel

  /** Line 260: clear the message panel and the small strip under the viewer. */
  clearPanel(): void {
    cgaFill(this.screen, 232, 104, 631, 183, Color.Black);
    cgaFill(this.screen, 276, 74, 355, 76, Color.Black);
    this.screen.printAt(14, 3, " ".repeat(26), Color.LightGray, Color.Black);
  }

  /** Line 240: put the resting picture back in the panel. */
  restoreCombadge(): void {
    this.screen.putImage(232, Y(104), this.combadge, "pset");
  }

  // ---------------------------------------------------- short range scan

  /** Lines 4440-4530: the 8x8 sector map. */
  drawMap(state: GameState, sensorsWorking: boolean): void {
    if (!sensorsWorking) {
      // Lines 4420-4430: static instead of a picture.
      const noise = [176, 177, 178, 219, 222, 221, 32].map((c) => chr(c));
      for (let row = 0; row < 8; row++) {
        let line = "";
        for (let i = 0; i < 24; i++) line += noise[Math.floor(Math.random() * 6)];
        this.screen.printAt(MAP_ROW + row, MAP_COL, line, Color.DarkGray, Color.Black);
      }
      return;
    }
    for (let row = 1; row <= 8; row++) {
      for (let col = 1; col <= 8; col++) this.drawCell(state.sectors[row - 1]?.[col - 1] ?? "empty", { row, col });
    }
  }

  /** Line 120: the empty grid, shown while travelling. */
  drawEmptyMap(): void {
    for (let row = 1; row <= 8; row++) for (let col = 1; col <= 8; col++) this.drawCell("empty", { row, col });
  }

  drawCell(cell: Cell, at: Coord): void {
    const r = MAP_ROW + at.row - 1;
    const c = MAP_COL + (at.col - 1) * 3;
    if (cell === "empty") {
      const grid = at.row === 8 ? `${chr(196)}${chr(193)}${chr(196)}` : `${chr(196)}${chr(197)}${chr(196)}`;
      this.screen.printAt(r, c, grid, Color.DarkGray, Color.Black);
      return;
    }
    const look = CELL_TEXT[cell];
    this.screen.printAt(r, c, look.text, look.color, Color.Black);
  }

  drawTorpedo(at: Coord, enemy: boolean): void {
    const r = MAP_ROW + at.row - 1;
    const c = MAP_COL + (at.col - 1) * 3;
    this.screen.printAt(r, c, enemy ? TORPEDO_TEXT.enemy : TORPEDO_TEXT.player, enemy ? Color.LightRed : Color.White, Color.Black);
  }

  // ------------------------------------------------------ alert lights

  /**
   * One step of the idle animation (lines 6220-6370): the running lights
   * under the viewer and the alert panels on both sides.
   */
  idleFrame(condition: Condition, enemies: number): void {
    // Running lights: dots moving outward from the middle.
    const positions = 8;
    const i = this.ledStep % (positions * 2);
    const index = Math.floor(i / 2);
    const on = i % 2 === 0;
    const x = 312 - index * 5;
    const color = on ? (condition === "red" ? Color.LightRed : Color.LightCyan) : Color.Black;
    this.screen.fillCircle(x, Y(76), 1, color);
    this.screen.fillCircle(639 - x - 8, Y(76), 1, color);
    this.ledStep++;

    if (i === 0) {
      // Alert panels change once per sweep.
      const steady = condition === "green" || condition === "none" || (condition === "docked" && enemies <= 0);
      let glyph: string;
      let glyphColor: ColorIndex;
      if (steady) {
        glyph = chr(177);
        glyphColor = Color.Green;
        this.flip = 1;
      } else {
        this.flip = this.flip === 1 ? 0 : 1;
        glyph = this.flip ? (condition === "yellow" ? chr(178) : chr(176)) : " ";
        glyphColor = condition === "yellow" ? Color.Yellow : Color.LightRed;
      }
      for (let row = 5; row <= 7; row++) {
        this.screen.printAt(row, 3, glyph, glyphColor, Color.Black);
        this.screen.printAt(row, 76, glyph, glyphColor, Color.Black);
      }
      cgaFill(this.screen, 300, 74, 332, 75, this.flip ? Color.Black : glyphColor);
    }
  }
}
