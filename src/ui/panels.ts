import { chr, Color, type ColorIndex, type VgaScreen } from "../screen";
import { ENERGY_UNIT, MAX_ENERGY, quadrantName, regionName, type GameState } from "../game";
import { cgaFill } from "./bridge";

// Box-drawing and shade characters used by the original panels.
const H = "─"; // ─
const HH = "═"; // ═
const LIGHT = "░"; // ░
const MEDIUM = "▒"; // ▒
const DARK = "▓"; // ▓
const FULL = "█"; // █

export const PANEL = Color.Cyan;
export const LABEL = Color.LightCyan;
export const VALUE = Color.Yellow;

/** PRINT USING "#####.#" */
export function fixed(value: number, width: number, decimals: number): string {
  return value.toFixed(decimals).padStart(width, " ");
}

function at(screen: VgaScreen, row: number, col: number, text: string, color: ColorIndex = PANEL): void {
  screen.printAt(row, col, text, color, Color.Black);
}

// ======================================================= main command panel

/** Lines 9740-9860: the main command panel (strings copied from the original). */
export function drawMainPanel(screen: VgaScreen): void {
  const bar = "╞▒▒▒▒▒▒▒▒▒▒▒▒▒╫▒▒▒╢";
  at(screen, 13, 1, "═╤" + "═".repeat(26) + "╦" + "═".repeat(50) + "╤");
  at(screen, 14, 1, "≡│SHORT RANGE SENSOR SCAN 8 ║┌" + "─".repeat(32) + "┬───────────────┐│");
  at(screen, 15, 1, " ╞══╤══╤══╤══╤══╤══╤══╤══╤══╣│ (_║██_MAIN_COMMAND_PANEL_███║_)|  _ __________ ││");
  const right = [
    "─╢├ ─ ─ ─ ┬─┬┬┬┬┬┬┬┬┬┬┬┬╖CONDITION:│ (_║_STARDATE_)││",
    "─╢│USED   " + bar + "DOCKED│     00000.0   ││",
    "─╢│SHIELDS" + bar + "*RED* │  _ __________ ││",
    "─╢│RESERVE" + bar + "YELLOW│ (_║_DEADLINE_)││",
    "─╢│TOTAL E" + bar + "GREEN │     00000.0   ││",
    "─╢├───────┼─┴┴┴┴┴┴┴┴┴┴┴┴╨───╫──────┴───┬───────────┤│",
    "─╢│REGION:|" + " ".repeat(17) + "║QUADR( , )│SECTOR( , )││",
    "─╢└───────┴─────────────────╨──────────┴───────────┘",
  ];
  right.forEach((text, i) => {
    at(screen, 16 + i, 1, `${i + 1}${i === 7 ? "└" : "├"}─`);
    at(screen, 16 + i, 28, text);
  });
  for (const [row, label] of [[17, "USED   "], [18, "SHIELDS"], [19, "RESERVE"], [20, "TOTAL E"]] as const) {
    at(screen, row, 31, label, LABEL);
  }
}

/** Lines 5860-6080: readouts on the main command panel. */
export function drawMainReadouts(screen: VgaScreen, s: GameState): void {
  at(screen, 14, 3, `SHORT RANGE SENSOR SCAN  ${chr(25)}`, LABEL);
  at(screen, 17, 69, fixed(s.stardate, 7, 1), VALUE);
  at(screen, 20, 69, fixed(s.deadline, 7, 1), VALUE);
  at(screen, 22, 39, quadrantName(s.quadrant.row, s.quadrant.col).padEnd(16).slice(0, 16), VALUE);
  at(screen, 22, 63, `${s.quadrant.col},${s.quadrant.row}`, VALUE);
  at(screen, 22, 75, `${s.sector.col},${s.sector.row}`, VALUE);

  // Condition marker: ▐ ▌ next to DOCKED / *RED* / YELLOW / GREEN.
  const marker = `${chr(222)} ${chr(221)}`;
  const rows: Record<string, [number, ColorIndex]> = {
    docked: [17, Color.LightGreen],
    red: [18, Color.LightRed],
    yellow: [19, Color.Yellow],
    green: [20, Color.LightGreen],
    none: [20, Color.LightGreen],
  };
  for (const row of [17, 18, 19, 20]) at(screen, row, 53, MEDIUM.repeat(3));
  const [row, color] = rows[s.condition] ?? [20, Color.LightGreen];
  at(screen, row, 53, marker, color);
  if (s.condition === "docked" && s.enemiesHere > 0) at(screen, 18, 53, marker, Color.LightRed);

  // Energy bars: 2 pixels per 200 energy, up to 100 pixels.
  const reserve = Math.floor(s.energy / ENERGY_UNIT);
  const shields = Math.floor(s.shields / ENERGY_UNIT);
  const used = Math.abs(Math.floor(50 - (reserve + shields)));
  bar(screen, 128, used * 2, Color.DarkGray);
  bar(screen, 136, shields * 2, Color.LightBlue);
  bar(screen, 144, reserve * 2, Color.Yellow);
  bar(screen, 152, (reserve + shields) * 2, Color.LightGreen);
}

function bar(screen: VgaScreen, y: number, width: number, color: ColorIndex): void {
  const w = Math.max(0, Math.min(103, width));
  cgaFill(screen, 304, y, 407, y + 6, Color.Black);
  if (w > 0) cgaFill(screen, 304, y, 304 + w, y + 6, color);
}

// ============================================================== info panel

/** Lines 10490-10600: the computer display used for short reports. */
export function drawInfoPanel(screen: VgaScreen): void {
  at(screen, 14, 30, ` _ ${"_".repeat(44)} _ `);
  at(screen, 15, 30, `(_║${MEDIUM.repeat(44)}║_)`);
  at(screen, 16, 30, `┌${H.repeat(48)}┐`);
  at(screen, 17, 30, `│${LIGHT.repeat(48)}│`);
  at(screen, 18, 30, `│${LIGHT.repeat(48)}│`);
  const left = `│${LIGHT.repeat(16)}`;
  at(screen, 19, 30, `${left}┌${H.repeat(31)}┘`);
  at(screen, 20, 30, `${left}│${" ".repeat(23)}┌${H.repeat(7)}┐`);
  at(screen, 21, 30, `${left}│${" ".repeat(23)}│${FULL.repeat(7)}│`);
  at(screen, 22, 30, `${left}│     ┌${H.repeat(17)}┘${FULL.repeat(7)}│`);
  at(screen, 23, 30, `${left}│     │${FULL.repeat(25)}│`);
}

/** Title line of the info panel (LOCATE 15,35). Spaces become ▒ like the original. */
export function infoTitle(screen: VgaScreen, text: string): void {
  at(screen, 15, 35, text.replace(/ /g, MEDIUM), Color.White);
}

/** Message lines inside the info panel (LOCATE 20,49 and 21,49). */
export function infoLines(screen: VgaScreen, first: string, second = ""): void {
  at(screen, 20, 49, first.padEnd(22).slice(0, 23), Color.LightGreen);
  at(screen, 21, 49, second.padEnd(22).slice(0, 23), Color.LightGreen);
}

// ============================================================== navigation

/** Lines 9870-9980. */
export function drawNavigationPanel(screen: VgaScreen): void {
  at(screen, 14, 32, `_ ${"_".repeat(43)} _`);
  at(screen, 15, 30, ` (_║${FULL}_NAVIGATION_${FULL.repeat(30)}║_)`);
  at(screen, 16, 30, "  _   __________   _   __________   _ __________  ");
  at(screen, 17, 30, " (_│ │_COURSE___) (_│ │_DISTANCE_) (_║_STARDATE_) ");
  at(screen, 18, 30, "    ╞   4 3 2  ╡  (_│ │_FACTOR___) (_║__00000.0_) ");
  at(screen, 19, 30, "    ╞  5--+--1 ╡  (_│ │_E.T.A.___) (_║_DEADLINE_) ");
  at(screen, 20, 30, "    ╘   6 7 8  ╛  (_│ │_00000.0__) (_║__00000.0_) ");
  at(screen, 21, 30, `  ________ _____ ╒${HH.repeat(31)}╕`);
  at(screen, 22, 30, ` (QUADRANT║_ , _)│${" ".repeat(31)}│`);
  at(screen, 23, 30, ` (_SECTOR_║_ , _)╘${HH.repeat(31)}╛`);
}

export function drawNavigationReadouts(screen: VgaScreen, s: GameState): void {
  at(screen, 18, 70, fixed(s.stardate, 7, 1), VALUE);
  at(screen, 20, 70, fixed(s.deadline, 7, 1), VALUE);
  at(screen, 14, 3, " ".repeat(26));
  at(screen, 14, 3, `REGION: ${regionName(s.quadrant.row, s.quadrant.col)}`, LABEL);
  at(screen, 22, 42, `${s.quadrant.col},${s.quadrant.row}`, VALUE);
  at(screen, 23, 42, `${s.sector.col},${s.sector.row}`, VALUE);
}

/** Prompt line of the navigation panel (LOCATE 22,48, 31 characters). */
export function navPrompt(screen: VgaScreen, text: string): void {
  at(screen, 22, 48, text.padEnd(31).slice(0, 31), Color.White);
}

// ======================================================= shields & energy

/** Lines 9990-10110. */
export function drawShieldPanel(screen: VgaScreen): void {
  const sp = " ".repeat(13);
  at(screen, 14, 32, `_ ${"_".repeat(43)} _`);
  at(screen, 15, 30, ` (_║${FULL}_SHIELD_&_ENERGY_CONTROL_${FULL.repeat(17)}║_)`);
  at(screen, 16, 30, ` ╓${H.repeat(13)}╥──╥${H.repeat(13)}╥──╥${H.repeat(13)}╖`);
  at(screen, 17, 30, ` ║${sp}║${LIGHT}${LIGHT}║${sp}║${FULL}${FULL}║${sp}║`);
  at(screen, 18, 30, ` ║${sp}║${LIGHT}${LIGHT}║${sp}║${FULL}${FULL}║${sp}║`);
  at(screen, 19, 30, ` ║${sp}╠══╣${sp}╠══╣${sp}║`);
  at(screen, 20, 30, ` ║${sp}║${DARK}${DARK}║${sp}║${MEDIUM}${MEDIUM}║${sp}║`);
  at(screen, 21, 30, ` ║${sp}║${DARK}${DARK}║${sp}║${MEDIUM}${MEDIUM}║${sp}║`);
  at(screen, 22, 30, " ╚_   _________╩══╩_ ___________╩══╩_ ___________╝");
  at(screen, 23, 30, " (_│ │_SHIELDS_)  (_║_RESERVE___)  (_║_CONSUMED__)");
}

/** Lines 7420-7430 / 7550-7610: the three vertical bars (height 0-50 units). */
export function drawShieldBars(screen: VgaScreen, shields: number, reserve: number, consumed: number): void {
  vbar(screen, 248, 352, shields, Color.LightBlue);
  vbar(screen, 384, 488, reserve, Color.Yellow);
  vbar(screen, 520, 623, consumed, Color.DarkGray);
}

function vbar(screen: VgaScreen, x1: number, x2: number, height: number, color: ColorIndex): void {
  const h = Math.max(0, Math.min(50, Math.floor(height)));
  cgaFill(screen, x1, 125, x2, 175, Color.Black);
  if (h > 0) cgaFill(screen, x1, 175 - h, x2, 175, color);
}

// ================================================================ tactical

/** Lines 10120-10230. */
export function drawTacticalPanel(screen: VgaScreen): void {
  const sp = " ".repeat(13);
  at(screen, 14, 30, ` (_║${FULL}_TACTICAL_&_DEFENSIVE_SYSTEMS_${FULL.repeat(12)}║_)`);
  at(screen, 15, 30, `┌${H.repeat(5)} ${H.repeat(3)} ${H.repeat(3)} ${H.repeat(3)} ${H.repeat(4)}┐¡    _ ___________        `);
  at(screen, 16, 30, `╞${" ".repeat(22)}╡│   (_║_PHASERS___)       `);
  at(screen, 17, 30, `└${H.repeat(2)} ${H.repeat(4)} ${H.repeat(3)} ${H.repeat(3)} ${H.repeat(3)} ${H.repeat(2)}┘¡${" ".repeat(25)}`);
  at(screen, 18, 30, `${H.repeat(24)}┼─ ── ── ── ── ── ── ──`);
  at(screen, 19, 30, `(_║_PHOTONS_)           ├${H.repeat(8)}${"┬".repeat(15)}──`);
  at(screen, 20, 30, ` _ _______ ${sp}│PHASERS ╞${sp}╡${LIGHT}${LIGHT}`);
  at(screen, 21, 30, `(_║COURSE_)▀ 4 3 2 ▀▐   ├${H.repeat(8)}${"┼".repeat(14)}┤${LIGHT}${LIGHT}`);
  at(screen, 22, 30, `          ▌5  ∙+∙  1▐   │RESERVE ╞${sp}╡${LIGHT}${LIGHT}`);
  at(screen, 23, 30, ` --${chr(26)} . ${chr(27)}--▌▄ 6 7 8 ▄▐   |SHIELDS ╞${sp}╡${LIGHT}${LIGHT}`);
}

/** Lines 8500-8550 / 7910-7920: horizontal bars of the tactical panel (0-50 units, 2 px each). */
export function drawTacticalBar(screen: VgaScreen, which: "phasers" | "reserve" | "shields", units: number): void {
  const y = which === "phasers" ? 152 : which === "reserve" ? 168 : 176;
  const color = which === "phasers" ? Color.LightRed : which === "reserve" ? Color.Yellow : Color.LightBlue;
  const w = Math.max(0, Math.min(50, Math.floor(units))) * 2;
  cgaFill(screen, 504, y, 604, y + 6, Color.Black);
  if (w > 0) cgaFill(screen, 504, y, 504 + w, y + 6, color);
}

/** Lines 7990-8070: status line of the tactical panel. */
export function tacticalStatus(s: GameState): string {
  const phasers = s.damage[3]!;
  const photons = s.damage[4]!;
  if (phasers < 0 && photons < 0) return " WEAPONS INOPERATIVE";
  if (s.condition === "docked") return s.enemiesHere > 0 ? "STATUS: *ALERT*/DOCKED" : " STATUS:    DOCKED";
  if (s.condition === "red") return s.shields >= 1000 ? " * RED ALERT *" : " DANGER:  SHIELDS LOW!";
  if (s.condition === "yellow") return " * YELLOW ALERT *";
  return " CONDITION:  GREEN";
}

export function tacticalLine(screen: VgaScreen, text: string, color: ColorIndex = Color.White): void {
  at(screen, 16, 31, text.padEnd(22).slice(0, 22), color);
}

// ======================================================== damage control

/** Lines 10240-10350. */
export function drawDamageControlPanel(screen: VgaScreen): void {
  const x = "_│-│_)║(_│-│";
  at(screen, 14, 30, `(_║_ENGINEERING_DAMAGE_CONTROL_${FULL.repeat(16)}║_)`);
  at(screen, 15, 30, `  _ ________   _____________ ║${MEDIUM.repeat(20)}`);
  at(screen, 16, 30, ` (_║_DIVERT_) (_+0250_UNITS_)║${MEDIUM}STARDATE:${MEDIUM}00000.0${MEDIUM}${MEDIUM}`);
  at(screen, 17, 30, ` (_║_BOOST__) (_-0500_UNITS_)║${MEDIUM.repeat(7)}╒${HH.repeat(12)}`);
  at(screen, 18, 30, `${HH.repeat(14)}╦${HH.repeat(14)}╣${MEDIUM.repeat(7)}│_ _________ `);
  at(screen, 19, 30, ` ________   _ ║ _   ________ ╠${MEDIUM}${LIGHT.repeat(5)}${MEDIUM}(_║_SHIELDS_)`);
  at(screen, 20, 30, `(SHIELDS${x}_WARP___)║${MEDIUM.repeat(7)}│_ _________ `);
  at(screen, 21, 30, `(L.R.SEN${x}_S.R.SEN)╠${MEDIUM}${LIGHT.repeat(5)}${MEDIUM}(_║_RESERVE_)`);
  at(screen, 22, 30, `(DAMAGE_${x}COMPUTER)║${MEDIUM.repeat(7)}│_ _________ `);
  at(screen, 23, 30, `(PHOTONS${x}_PHASERS)╠${MEDIUM}${LIGHT.repeat(5)}${MEDIUM}(_║_CONSUMED)`);
}

/**
 * Selection slots of the damage control panel (lines 9080-9150), in the
 * order the cursor visits them, with their system number, row and column.
 */
export const DAMAGE_SLOTS: { system: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8; row: number; col: number }[] = [
  { system: 1, row: 20, col: 46 },
  { system: 2, row: 21, col: 46 },
  { system: 8, row: 22, col: 46 },
  { system: 4, row: 23, col: 46 },
  { system: 7, row: 20, col: 42 },
  { system: 3, row: 21, col: 42 },
  { system: 6, row: 22, col: 42 },
  { system: 5, row: 23, col: 42 },
];

/** Lines 9460-9550: +/- for every system and the energy readouts. */
export function drawDamageReadouts(screen: VgaScreen, s: GameState): void {
  DAMAGE_SLOTS.forEach((slot, i) => {
    const ok = s.damage[slot.system - 1]! >= 0;
    at(screen, slot.row, slot.col, "_");
    at(screen, slot.row, i < 4 ? 48 : 40, ok ? "+" : "-", ok ? Color.LightGreen : Color.LightRed);
  });
  at(screen, 19, 61, fixed(Math.floor(s.shields), 5, 0), VALUE);
  at(screen, 21, 61, fixed(Math.floor(s.energy), 5, 0), VALUE);
  at(screen, 23, 61, fixed(Math.floor(MAX_ENERGY - (s.energy + s.shields)), 5, 0), VALUE);
  at(screen, 16, 71, fixed(s.stardate, 7, 1), VALUE);
}

export function markDamageSlot(screen: VgaScreen, index: number, selected: boolean): void {
  const slot = DAMAGE_SLOTS[index];
  if (!slot) return;
  at(screen, slot.row, slot.col, selected ? chr(178) : "_", selected ? Color.Yellow : PANEL);
}

// =================================================== course computer, LRS

/** Lines 10360-10470: Computer Generated Course panel. */
export function drawCgcPanel(screen: VgaScreen): void {
  const x = MEDIUM.repeat(15);
  at(screen, 14, 30, `(_║__COMPUTER_GENERATED_COURSE_${FULL.repeat(16)}║_)`);
  at(screen, 15, 30, `${MEDIUM.repeat(36)}${DARK}${DARK}4${DARK}${DARK}3${DARK}${DARK}2${DARK}${DARK}${MEDIUM.repeat(3)}`);
  at(screen, 16, 30, `${MEDIUM}«TARGET»${MEDIUM.repeat(5)}(_║_COURSE___)${MEDIUM}-->${MEDIUM.repeat(3)}${DARK}${DARK}${LIGHT.repeat(9)}${DARK}${DARK}${MEDIUM}${MEDIUM}`);
  at(screen, 17, 30, `${MEDIUM.repeat(3)}${LIGHT.repeat(3)}${MEDIUM.repeat(29)}${DARK}5${LIGHT.repeat(3)}${MEDIUM}.${MEDIUM}${LIGHT.repeat(3)}1${DARK}${MEDIUM}${MEDIUM}`);
  at(screen, 18, 30, `${MEDIUM.repeat(3)}O F${MEDIUM.repeat(4)}${FULL.repeat(23)}${MEDIUM}${MEDIUM}${DARK}${DARK}${LIGHT.repeat(9)}${DARK}${DARK}${MEDIUM}${MEDIUM}`);
  at(screen, 19, 30, `${MEDIUM.repeat(3)}${LIGHT.repeat(3)}${MEDIUM.repeat(4)}${FULL}=-@${FULL}«----${DARK.repeat(3)}----»${FULL}*-]${FULL}${MEDIUM.repeat(3)}${DARK}${DARK}6${DARK}${DARK}7${DARK}${DARK}8${DARK}${DARK}${MEDIUM.repeat(3)}`);
  at(screen, 20, 30, `${MEDIUM}${MEDIUM}${FULL.repeat(39)}${MEDIUM.repeat(9)}`);
  at(screen, 21, 30, `${MEDIUM}${MEDIUM}${FULL}(   ,   )${FULL}${x}${MEDIUM}${MEDIUM}${FULL}(   ,   )${FULL}${MEDIUM.repeat(9)}`);
  at(screen, 22, 30, `${MEDIUM}${MEDIUM}${FULL.repeat(11)}${MEDIUM}(_║_SHIELDS__)${MEDIUM}${MEDIUM}${FULL.repeat(11)}${MEDIUM.repeat(9)}`);
  at(screen, 23, 30, `${x}${FULL.repeat(5)}${MEDIUM.repeat(3)}%${FULL.repeat(3)}${MEDIUM.repeat(23)}`);
}

/** Lines 2700-2740 and 7180-7190: long range scan readout. */
export function drawLongRangeScan(screen: VgaScreen, s: GameState, scan: (number | null)[][]): void {
  at(screen, 15, 35, "LONG RANGE SENSORS".replace(/ /g, MEDIUM), Color.White);
  at(screen, 21, 49, `${chr(17)}═══╡ SENSOR DATA`, Color.LightGreen);
  at(screen, 23, 54, `${FULL}QUADRANT:${FULL}${FULL}(${s.quadrant.col},${s.quadrant.row})`, Color.LightGreen);
  at(screen, 17, 47, "#ENEMY│#STARBASES│#BODIES", Color.LightGreen);
  scan.forEach((line, i) => {
    let text = LIGHT;
    for (const value of line) text += value === null ? `***${LIGHT}` : `${String(value + 1000).slice(-3)}${LIGHT}`;
    at(screen, 19 + i * 2, 31, `${text}${LIGHT}`, Color.White);
  });
}

/** Lines 4750-4880: cumulative galactic record (numbers). */
export function drawGalacticRecord(screen: VgaScreen, s: GameState): void {
  at(screen, 14, 30, `(_║${FULL}_CUMULATIVE_GALACTIC_RECORD_${FULL.repeat(15)}║_)`);
  at(screen, 15, 30, "     1     2     3     4     5     6     7     8  ", LABEL);
  for (let r = 1; r <= 8; r++) {
    let line = `  ${r} `;
    for (let c = 1; c <= 8; c++) {
      const value = s.record[r - 1]?.[c - 1] ?? 0;
      const here = r === s.quadrant.row && c === s.quadrant.col;
      const cell = value === 0 ? H.repeat(3) : String(value + 1000).slice(-3);
      line += (c === 1 ? "" : `${H}${chr(197)}`) + (here ? chr(26) : c === 1 ? "" : H) + cell;
    }
    at(screen, 15 + r, 30, line.slice(0, 50), Color.White);
  }
}

/** Lines 7030-7120: the galaxy chart with region names. */
export function drawGalaxyChart(screen: VgaScreen): void {
  const x = " I II III IV┼I II III IV";
  at(screen, 14, 30, `(_║${FULL.repeat(14)}_THE__GALAXY_${FULL.repeat(16)}║_)`);
  at(screen, 15, 30, `           ┌──1──2──3──4─┬5──6──7──8──┐          `);
  const rows = [
    ["ANTARES ───┤", "├─── SIRIUS"],
    ["RIGEL ─────┤", "├──── DENEB"],
    ["PROCYON ───┤", "├── CAPELLA"],
    ["VEGA ──────┤", "│BETELGEUSE"],
    ["CANOPUS ───┤", "├ ALDEBARAN"],
    ["ALTAIR ────┤", "├── REGULUS"],
    ["SAGITTARIUS│", "├─ ARCTURUS"],
    ["POLLUX ────┘", "└──── SPICA"],
  ];
  rows.forEach(([left, right], i) => at(screen, 16 + i, 30, `${left}${i + 1}${x}${i + 1}${right}`, Color.White));
}
