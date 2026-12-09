import {
  Game,
  starbaseNumber,
  System,
  systemName,
  type Coord,
  type GameEvent,
  type GameOverReason,
  type SystemId,
} from "../game";
import { Countdown, type Key } from "../runtime";
import { chr, Color, type ColorIndex, type VgaScreen } from "../screen";
import { Bridge, type ViewerPicture } from "./bridge";
import { Controls } from "./controls";
import { COMPUTER, CRUSHER, DATA, DR_CRUSHER, ENGINEERING, LAFORGE, RIKER, splitSpeaker, TROI, WORF } from "./crew";
import {
  DAMAGE_SLOTS,
  drawCgcPanel,
  drawDamageControlPanel,
  drawDamageReadouts,
  drawGalacticRecord,
  drawGalaxyChart,
  drawInfoPanel,
  drawLongRangeScan,
  drawMainPanel,
  drawMainReadouts,
  drawNavigationPanel,
  drawNavigationReadouts,
  drawShieldBars,
  drawShieldPanel,
  drawTacticalBar,
  drawTacticalPanel,
  fixed,
  infoLines,
  infoTitle,
  markDamageSlot,
  navPrompt,
  tacticalLine,
  tacticalStatus,
} from "./panels";
import type { Sfx } from "./sfx";

/** How a session ended. */
export type SessionEnd = { kind: "gameOver"; reason: GameOverReason; rating: number } | { kind: "newGame" };

const TEXT = Color.LightGray;
const COL = 30;

/** Pick the starbase picture for the viewer (lines 600-710). */
export function starbasePicture(number: number, docked: boolean): ViewerPicture {
  if (docked) {
    if (number > 100) return "e";
    if (number < 100) return number % 2 === 0 ? "h" : "f";
    return "g";
  }
  if (number > 100) return "b";
  if (number < 100) return "d";
  return "c";
}

const sector = (c: Coord): string => `(${c.col},${c.row})`;

/**
 * One mission on the bridge: the command menus of 001.BAS, driven by the
 * Game engine. Each method mirrors one routine of the original.
 */
export class Session {
  private readonly countdown = new Countdown();
  private timerSource: unknown = null;
  /** The last enemy torpedo position drawn on the map, to erase it. */
  private torpedoAt: Coord | null = null;

  constructor(
    private readonly screen: VgaScreen,
    private readonly controls: Controls,
    private readonly bridge: Bridge,
    private readonly sfx: Sfx,
    private readonly game: Game,
  ) {
    controls.idleAnimation = () => this.bridge.idleFrame(this.game.state.condition, this.game.state.enemiesHere);
  }

  private get s() {
    return this.game.state;
  }

  // ============================================================ helpers

  /** Print a message line in the panel (LOCATE row,30). Speaker prefixes get their own color. */
  private say(row: number, line: string, col = COL, color: ColorIndex = TEXT): void {
    const split = splitSpeaker(line);
    if (split) {
      this.screen.printAt(row, col, split.speaker, split.color, Color.Black);
      this.screen.printAt(row, col + split.speaker.length, split.rest, color, Color.Black);
    } else {
      this.screen.printAt(row, col, line, color, Color.Black);
    }
  }

  /** Clear the panel, then print lines starting at `row`. */
  private panel(row: number, ...lines: string[]): void {
    this.bridge.clearPanel();
    lines.forEach((line, i) => this.say(row + i, line));
  }

  /** GOSUB 210: wait for a key or 15 seconds, then show the resting picture. */
  private async pause(): Promise<void> {
    void this.sfx.pauseStart();
    await this.controls.pause(15);
    this.bridge.restoreCombadge();
    void this.sfx.pauseEnd();
  }

  /** GOSUB 320: wait for a key or `seconds` (TD), then show the resting picture. */
  private async wait(seconds = 3.5): Promise<void> {
    await this.controls.pause(seconds);
    this.bridge.restoreCombadge();
    void this.sfx.pauseEnd();
  }

  private drawMap(): void {
    this.bridge.drawMap(this.s, this.s.damage[System.ShortRangeSensors - 1]! >= 0);
  }

  /** Keep the countdown in step with the engine's timer request. */
  private syncTimer(): void {
    const t = this.game.timer;
    if (t !== this.timerSource) {
      this.timerSource = t;
      if (t) this.countdown.reset(t.seconds);
    }
  }

  private async waitMenu() {
    this.syncTimer();
    return this.controls.waitMenu(this.game.timer ? this.countdown : null);
  }

  /** Run a menu choice that came from the timer: the Romulans act. */
  private async timerEvent(): Promise<void> {
    const t = this.game.timer;
    if (!t) return;
    await this.present(this.game.timerFired(t.kind));
    // ON TIMER repeats with the same interval unless the engine asked for a new one.
    if (this.game.timer === t) this.countdown.reset(t.seconds);
    this.syncTimer();
  }

  /** Read one key from the allowed set; function keys that are enabled are returned too. */
  private async readKey(accept: (key: Key) => boolean, cursor?: { row: number; col: number; glyph?: string }): Promise<Key> {
    for (;;) {
      if (cursor) this.screen.printAt(cursor.row, cursor.col, cursor.glyph ?? chr(219), Color.White, Color.Black);
      const key = await this.controls.waitKey();
      if (key.fn !== null && this.controls.isEnabled(key.fn)) return key;
      if (accept(key)) return key;
    }
  }

  // ======================================================== mission start

  /** Run the mission until it ends. */
  async run(): Promise<SessionEnd> {
    this.bridge.drawBase();
    this.bridge.stars();
    this.controls.keysOff();
    await this.incomingMessage();
    await this.present(this.game.startMission());
    return this.commandLoop();
  }

  /** 003.BAS lines 2550-2840: the priority message from Starfleet. */
  private async incomingMessage(): Promise<void> {
    this.bridge.clearPanel();
    this.controls.setKeys({ 1: "_OPEN_", 10: "IGNORE" });
    this.say(14, `${DATA}Incoming visual message, Captain.`);
    this.say(15, "It is a priority-one sub-space message from");
    this.say(16, "Starfleet Command. ");
    const result = await this.controls.waitMenu(null).catch(() => ({ kind: "key" as const, fn: 1 }));
    if (result.kind === "key" && result.fn === 10) {
      this.controls.keysOff();
      this.say(18, "I'LL VIEW IT IN MY READY ROOM, MR. DATA.", COL, Color.White);
      this.say(19, "NUMBER ONE, YOU HAVE THE BRIDGE.", COL, Color.White);
      await this.wait(3);
      return;
    }
    this.say(18, "PUT IT ON MAIN VIEWER...", COL, Color.White);
    this.say(20, `${DATA}Aye, Sir.`);
    await this.wait(3);
    await this.admiralMessage();
  }

  /** Lines 2300-2790: Admiral Hamilton's message, typed out on the viewer. */
  private async admiralMessage(): Promise<void> {
    const s = this.s;
    const lines = [
      "I'm Admiral Hamilton of Starfleet Command.",
      "You are to abort all activities for a new",
      "mission. I want to start off by emphasizing",
      "the dire situation at hand. For now this   ",
      "information I'm about to reveal is limited ",
      "to the senior staff only until it is made  ",
      "public. Getting straight to the point,...  ",
      "as of stardate 48020, we have been at war  ",
      "with the Romulans. Half the fleet are away ",
      "on missions to intercept the Romulan threat",
      "and the rest are standing by. We are fight-",
      "ing a defensive war. Your mission is to    ",
      "search your assigned perimeter of space for",
      "all Romulan vessels and destroy them before",
      `stardate ${s.deadline.toFixed(1)} after which, it is `,
      "estimated, they will have deployed enough  ",
      "warbirds to overpower Starfleet and capture",
      "Federation headquarters. It is vital you   ",
      "succeed. Refer to your computer files for  ",
      "a more detailed briefing of the situation  ",
      "and your new orders.    -- STARFLEET OUT --",
    ];
    this.bridge.clearViewer();
    this.bridge.showPicture("a");
    void this.sfx.click();
    this.bridge.clearPanel();
    drawInfoPanel(this.screen);
    infoLines(this.screen, `PRESS [${chr(24)}] TO REPEAT`, "LAST SENTENCE.");
    this.controls.setKeys({ 1: "CLOSE" });

    let i = 0;
    while (i < lines.length) {
      const line = lines[i] ?? "";
      this.screen.printAt(8, 13, " ".repeat(44), Color.White, Color.Black);
      for (let c = 0; c < line.length; c++) {
        this.screen.printAt(8, 13 + c, line.charAt(c), Color.LightCyan, Color.Black);
        this.screen.printAt(8, 60, i < lines.length - 1 ? chr(25) : " ", Color.White, Color.Black);
        await this.controls.delay(18);
      }
      void this.sfx.click();
      const key = await Promise.race([this.controls.waitKey(), this.controls.delay(2500).then(() => null)]);
      if (key?.fn === 1) break;
      if (key?.name === "ArrowUp") {
        if (i > 0) i--;
        continue;
      }
      i++;
    }
    this.controls.keysOff();
    void this.sfx.beep();
    this.bridge.clearViewer();
    this.screen.printAt(8, 25, `${chr(240).repeat(4)}   END TRANSMISSION   ${chr(240).repeat(4)}`, Color.White, Color.Black);
    await this.wait(2);
  }

  // ======================================================== command menu

  /** Lines 1720 / 5740-6210: the main command panel loop. */
  private async commandLoop(): Promise<SessionEnd> {
    for (;;) {
      if (this.game.isOver) return this.gameOver();
      await this.present(this.game.commandPanelCheck());
      if (this.game.isOver) return this.gameOver();

      this.bridge.clearPanel();
      drawMainPanel(this.screen);
      drawMainReadouts(this.screen, this.s);
      this.drawMap();
      this.controls.setKeys({
        1: "NAVIG",
        2: "SHIELD",
        3: "TACTIC",
        4: "ENGINE",
        5: "S.R.S.",
        6: "SCANS",
        7: `${chr(177)}HELP${chr(177)}`,
        8: "STATUS",
        9: "ORDERS",
        10: `${chr(177)}ABORT`,
      });

      const choice = await this.waitMenu();
      if (choice.kind === "timer") {
        await this.timerEvent();
        continue;
      }
      switch (choice.fn) {
        case 1:
          await this.navigation();
          break;
        case 2:
          await this.shieldControl();
          break;
        case 3:
          await this.tactical();
          break;
        case 4:
          await this.engineering();
          break;
        case 5:
          await this.rescan();
          break;
        case 6:
          await this.longRangeScan();
          break;
        case 7:
          await this.libraryNotice("GETTING STARTED");
          break;
        case 8:
          await this.missionStatus();
          break;
        case 9:
          await this.orders();
          break;
        case 10: {
          const end = await this.abort();
          if (end) return end;
          break;
        }
      }
    }
  }

  private gameOver(): SessionEnd {
    return { kind: "gameOver", reason: this.s.gameOver?.reason ?? "resigned", rating: this.game.rating() };
  }

  // ========================================================== navigation

  /** Lines 6380-6870. */
  private async navigation(): Promise<void> {
    const s = this.s;
    for (;;) {
      this.bridge.clearPanel();
      drawNavigationPanel(this.screen);
      drawNavigationReadouts(this.screen, s);
      this.controls.setKeys({ 1: "EXIT", 5: "RESET", 6: "SCANS", 7: "RECORD", 8: "CHART", 10: "ENERGY" });

      // Course 1-8.
      navPrompt(this.screen, "ENTER COURSE # w/IN RANGE 1-8");
      let key = await this.readKey((k) => /^[1-8]$/.test(k.name), { row: 17, col: 34 });
      if (key.fn !== null) {
        if (await this.navigationKey(key.fn)) return;
        continue;
      }
      void this.sfx.click();
      const course = Number(key.name);
      this.screen.printAt(17, 34, key.name, Color.Yellow, Color.Black);

      // Distance 1-9.
      navPrompt(this.screen, "ENTER DISTANCE TO NEW LOCATION");
      key = await this.readKey((k) => /^[1-9]$/.test(k.name), { row: 17, col: 51 });
      if (key.fn !== null) {
        if (await this.navigationKey(key.fn)) return;
        continue;
      }
      void this.sfx.click();
      const distance = Number(key.name);
      this.screen.printAt(17, 51, key.name, Color.Yellow, Color.Black);

      // Warp or impulse.
      const warpOk = s.damage[System.WarpEngines - 1]! >= 0;
      navPrompt(this.screen, warpOk ? "(W)arp  or  (I)mpulse factor?" : "*NOTICE| DAMAGE: (I)mpulse ONLY");
      key = await this.readKey((k) => (warpOk ? /^[wWiI]$/ : /^[iI]$/).test(k.name), { row: 22, col: 47, glyph: chr(16) });
      if (key.fn !== null) {
        if (await this.navigationKey(key.fn)) return;
        continue;
      }
      this.screen.printAt(22, 47, chr(179), Color.Cyan, Color.Black);
      const warp = key.name.toLowerCase() === "w";
      this.screen.printAt(18, 53, warp ? "_WARP___" : "_IMPULSE_", Color.Yellow, Color.Black);

      if (!warp) {
        navPrompt(this.screen, "");
        this.screen.printAt(20, 54, fixed(s.stardate + 0.01 * distance, 7, 1), Color.Yellow, Color.Black);
        this.controls.keysOff();
        await this.present(this.game.navigate(course, distance, { kind: "impulse" }));
        return;
      }

      // Warp factor with the arrow keys (lines 6660-6800).
      navPrompt(this.screen, `SELECT WARP FACTOR: use [${chr(24)}${chr(25)}] `);
      this.screen.printAt(18, 49, chr(16), Color.White, Color.Black);
      let factor = 9;
      for (;;) {
        this.screen.printAt(18, 51, String(factor), Color.Yellow, Color.Black);
        this.screen.printAt(20, 54, fixed(s.stardate + distance / factor, 7, 1), Color.Yellow, Color.Black);
        key = await this.readKey((k) => ["ArrowUp", "ArrowDown", "Enter"].includes(k.name));
        if (key.fn !== null) break;
        if (key.name === "ArrowUp") factor = factor >= 9 ? 1 : factor + 1;
        else if (key.name === "ArrowDown") factor = factor <= 1 ? 9 : factor - 1;
        else break;
      }
      if (key.fn !== null) {
        if (await this.navigationKey(key.fn)) return;
        continue;
      }
      void this.sfx.click();
      this.screen.printAt(18, 49, "_", Color.Cyan, Color.Black);
      navPrompt(this.screen, "");
      this.controls.keysOff();
      await this.present(this.game.navigate(course, distance, { kind: "warp", factor }));
      return;
    }
  }

  /** Function keys inside the navigation panel. Returns true to leave navigation. */
  private async navigationKey(fn: number): Promise<boolean> {
    switch (fn) {
      case 1:
        return true;
      case 6:
        await this.longRangeScan();
        return false;
      case 7:
        await this.galacticRecord();
        return false;
      case 8:
        await this.galaxyChart();
        return false;
      case 10:
        await this.energyReadout();
        return false;
      default:
        return false; // 5 RESET redraws the panel
    }
  }

  /** Lines 6910-6980: energy bars shown from the navigation panel. */
  private async energyReadout(): Promise<void> {
    this.bridge.clearPanel();
    drawShieldPanel(this.screen);
    const split = this.game.shieldSplit();
    drawShieldBars(this.screen, split.shields, split.reserve, split.consumed);
    await this.pause();
  }

  // ======================================================== scans & charts

  /** Lines 7140-7210: long range scan. */
  private async longRangeScan(): Promise<void> {
    this.bridge.clearPanel();
    drawInfoPanel(this.screen);
    if (this.s.damage[System.LongRangeSensors - 1]! < 0) {
      infoTitle(this.screen, "LONG RANGE SENSORS");
      infoLines(this.screen, "", "SENSORS INOPERABLE");
      void this.sfx.sensorsDown();
      await this.wait(60);
      return;
    }
    drawLongRangeScan(this.screen, this.s, this.game.longRangeScan());
    await this.wait(60);
  }

  /** Lines 7220-7240 / 4730-4900. */
  private async galacticRecord(): Promise<void> {
    this.bridge.clearPanel();
    if (this.s.damage[System.LibraryComputer - 1]! < 0) {
      await this.computerOffline();
      return;
    }
    drawGalacticRecord(this.screen, this.s);
    await this.wait(60);
  }

  /** Lines 7000-7130. */
  private async galaxyChart(): Promise<void> {
    this.bridge.clearPanel();
    drawGalaxyChart(this.screen);
    await this.wait(60);
  }

  /** Lines 11420-11460: rescan the quadrant. */
  private async rescan(): Promise<void> {
    this.bridge.clearPanel();
    drawInfoPanel(this.screen);
    infoTitle(this.screen, "SHORT RANGE SENSOR SCAN");
    this.screen.printAt(14, 3, `SHORT RANGE SENSOR SCAN ${chr(25)} `, Color.LightCyan, Color.Black);
    const ok = this.s.damage[System.ShortRangeSensors - 1]! >= 0;
    this.screen.printAt(21, 50, ok ? "RESCANNING QUADRANT" : "SENSORS DAMAGED", Color.LightGreen, Color.Black);
    void this.sfx.click();
    this.drawMap();
    await this.wait(1.5);
  }

  /** Lines 930-990: the library computer is damaged. */
  private async computerOffline(): Promise<void> {
    drawInfoPanel(this.screen);
    infoTitle(this.screen, "CONTROL PANEL STATUS:");
    infoLines(this.screen, "MAIN COMPUTER", "FUNCTIONS OFF-LINE");
    await this.pause();
  }

  /** Placeholder for library computer pages that are not ported yet. */
  private async libraryNotice(title: string): Promise<void> {
    this.bridge.clearPanel();
    drawInfoPanel(this.screen);
    infoTitle(this.screen, title);
    infoLines(this.screen, "LIBRARY FILES", "NOT YET AVAILABLE");
    await this.wait(3);
  }

  // ============================================================== shields

  /** Lines 7250-7640. */
  private async shieldControl(): Promise<void> {
    const s = this.s;
    this.controls.keysOff();
    this.bridge.clearPanel();
    if (s.damage[System.ShieldControl - 1]! < 0) {
      void this.sfx.dud();
      drawInfoPanel(this.screen);
      infoTitle(this.screen, "SHIELD & ENERGY");
      infoLines(this.screen, "SHIELD CONTROL IS", "INOPERATIVE");
      await this.pause();
      return;
    }
    if (s.condition === "docked") {
      void this.sfx.beep();
      this.screen.printAt(14, 31, `_ ${"_".repeat(42)} _`, Color.Cyan, Color.Black);
      this.screen.printAt(15, 30, `(_${chr(186)}${chr(219)}${chr(219)}_SHIELD_&_ENERGY_${chr(219).repeat(23)}${chr(186)}_)`, Color.Cyan, Color.Black);
      this.say(17, `${LAFORGE}Shield control is unnecessary.`);
      this.say(18, "The station's shields surround and protect the");
      this.say(19, "the Enterprise. Our shields are fully lowered,");
      this.say(20, "and our energy reserves have been completely");
      this.say(21, "restored.                               ----");
      await this.pause();
      return;
    }

    drawShieldPanel(this.screen);
    const split = this.game.shieldSplit();
    const consumed = split.consumed;
    let shields = split.shields;
    let reserve = split.reserve;
    for (;;) {
      drawShieldBars(this.screen, shields, reserve, consumed);
      const key = await this.readKey((k) => ["ArrowUp", "ArrowDown", "8", "2", "Enter"].includes(k.name), { row: 23, col: 34 });
      if (key.name === "Enter") break;
      if (key.name === "ArrowUp" && shields < 50 && reserve > 0) shields++;
      else if (key.name === "ArrowDown" && shields > 0) shields--;
      else if (key.name === "8") shields += shields <= 40 && reserve >= 10 ? 10 : reserve;
      else if (key.name === "2") shields = shields >= 10 ? shields - 10 : 0;
      reserve = 50 - shields - consumed;
    }
    await this.present(this.game.setShields(shields));
  }

  // ============================================================= tactical

  /** Lines 7810-7980. */
  private async tactical(): Promise<void> {
    for (;;) {
      const s = this.s;
      this.bridge.clearPanel();
      drawTacticalPanel(this.screen);
      tacticalLine(this.screen, tacticalStatus(s), s.condition === "red" ? Color.LightRed : Color.White);
      drawTacticalBar(this.screen, "reserve", Math.floor(s.energy / 200));
      drawTacticalBar(this.screen, "shields", Math.floor(s.shields / 200));
      drawTacticalBar(this.screen, "phasers", 0);
      const photonsOk = s.damage[System.PhotonTubes - 1]! >= 0;
      const phasersOk = s.damage[System.PhaserControl - 1]! >= 0;
      this.screen.printAt(19, 44, !photonsOk ? "DAMAGED " : s.torpedoes <= 0 ? `${chr(17)} NONE ${chr(16)}` : "DISARMED", Color.White, Color.Black);
      this.screen.printAt(20, 33, "____", Color.Cyan, Color.Black);
      this.screen.printAt(20, 35, String(s.torpedoes).padStart(2, " "), Color.Yellow, Color.Black);
      this.screen.printAt(18, 61, phasersOk ? "DISARMED" : "DAMAGED ", Color.White, Color.Black);
      this.controls.setKeys({
        1: "EXIT",
        2: "C.G.C",
        3: photonsOk && s.torpedoes > 0 ? "PHOTON" : null,
        4: phasersOk ? "PHASER" : null,
      });

      const choice = await this.waitMenu();
      if (choice.kind === "timer") {
        await this.timerEvent();
        if (this.game.isOver) return;
        continue;
      }
      if (choice.fn === 1) return;
      if (choice.fn === 2) {
        await this.courseComputer();
        continue;
      }
      if (choice.fn === 3) {
        if (await this.photonTorpedo()) return;
        continue;
      }
      if (choice.fn === 4) {
        if (await this.phasers()) return;
      }
    }
  }

  /** Lines 8130-8290. Returns true when a torpedo was fired. */
  private async photonTorpedo(): Promise<boolean> {
    this.controls.setKeys({ 1: "CANCEL", 2: "C.G.C." });
    for (;;) {
      this.screen.printAt(19, 44, "   ARMED", Color.LightRed, Color.Black);
      tacticalLine(this.screen, "ENTER TORPEDO COURSE ");
      this.screen.printAt(23, 36, " ", Color.White, Color.Black);
      let key = await this.readKey((k) => /^[1-8]$/.test(k.name), { row: 23, col: 34, glyph: chr(176) });
      if (key.fn === 1) return false;
      if (key.fn === 2) {
        await this.courseComputer();
        this.bridge.clearPanel();
        drawTacticalPanel(this.screen);
        continue;
      }
      const whole = Number(key.name);
      this.screen.printAt(23, 34, key.name, Color.Yellow, Color.Black);

      key = await this.readKey((k) => /^[0-9]$/.test(k.name) || k.name === "Enter" || k.name === "Backspace", { row: 23, col: 36, glyph: chr(176) });
      if (key.fn === 1) return false;
      if (key.fn === 2 || key.name === "Backspace") continue;
      const tenths = key.name === "Enter" ? 0 : Number(key.name);
      this.screen.printAt(23, 36, String(tenths), Color.Yellow, Color.Black);

      tacticalLine(this.screen, "READY TO FIRE ON MARK", Color.LightRed);
      key = await this.controls.waitKey();
      if (key.fn === 1) return false;
      this.controls.keysOff();
      void this.sfx.beep();
      this.bridge.clearPanel();
      this.say(19, `${WORF}Photon torpedo launched.`);
      await this.present(this.game.fireTorpedo(whole, tenths));
      return true;
    }
  }

  /** Lines 8300-8650. Returns true when phasers were fired. */
  private async phasers(): Promise<boolean> {
    const s = this.s;
    this.controls.setKeys({ 1: "CANCEL", 2: "C.G.C." });
    this.screen.printAt(18, 61, "─ ─ARMED", Color.LightRed, Color.Black);
    tacticalLine(this.screen, `POWER UP PHASERS (${chr(27)}${chr(26)})`);
    let reserve = this.game.phaserUnits();
    let power = 0;
    for (;;) {
      drawTacticalBar(this.screen, "phasers", power);
      drawTacticalBar(this.screen, "reserve", reserve);
      const key = await this.readKey((k) => ["ArrowLeft", "ArrowRight", "Enter"].includes(k.name), { row: 20, col: 78, glyph: ` ${chr(178)}` });
      this.screen.printAt(20, 78, chr(176).repeat(2), Color.Cyan, Color.Black);
      if (key.fn === 1) return false;
      if (key.fn === 2) {
        await this.courseComputer();
        return false;
      }
      if (key.name === "ArrowRight" && power < 50 && reserve > 0) {
        power++;
        reserve--;
      } else if (key.name === "ArrowLeft" && power > 0) {
        power--;
        reserve++;
      } else if (key.name === "Enter") break;
    }
    if (power <= 0) return false;
    this.controls.keysOff();
    this.bridge.clearPanel();
    if (s.enemiesHere < 1 && s.starbasesHere > 0) void this.sfx.phaser();
    await this.present(this.game.firePhasers(power));
    return true;
  }

  /** Lines 9560-9650 and 4940-5240: Computer Generated Course. */
  private async courseComputer(): Promise<void> {
    const s = this.s;
    this.controls.setKeys({ 1: "CANCEL" });
    this.bridge.clearPanel();
    if (s.damage[System.LibraryComputer - 1]! < 0) {
      await this.computerOffline();
      return;
    }
    if (s.enemiesHere <= 0) {
      this.say(14, `${WORF}Sensors read no enemy`);
      this.say(15, "vessels in the quadrant.");
      await this.pause();
      return;
    }
    drawCgcPanel(this.screen);
    this.screen.printAt(19, 33, String(s.enemiesHere), Color.Yellow, Color.Black);
    for (const target of this.game.courseToEnemies()) {
      this.screen.printAt(17, 33, String(target.slot), Color.Yellow, Color.Black);
      this.screen.printAt(21, 62, ` ${target.sector.col} , ${target.sector.row}`, Color.Yellow, Color.Black);
      this.screen.printAt(21, 34, ` ${s.sector.col} , ${s.sector.row}`, Color.Yellow, Color.Black);
      this.screen.printAt(17, 70, target.course.toFixed(1), Color.White, Color.Black);
      this.screen.printAt(19, 51, String(target.distance), Color.White, Color.Black);
      this.screen.printAt(23, 50, String(target.energyPercent).padStart(3, " "), Color.White, Color.Black);
      const key = await this.readKey((k) => k.name === "Enter" || k.name === " ");
      if (key.fn === 1) return;
      void this.sfx.beep();
    }
  }

  // ========================================================= engineering

  /** Lines 8790-9450. */
  private async engineering(): Promise<void> {
    for (;;) {
      const s = this.s;
      this.bridge.clearPanel();
      drawDamageControlPanel(this.screen);
      drawDamageReadouts(this.screen, s);
      const damageControl = s.damage[System.DamageControl - 1]! >= 0;
      const docked = s.condition === "docked";
      this.controls.setKeys({
        1: "EXIT",
        3: !docked && damageControl && this.game.canBoost() ? "BOOST" : null,
        4: !docked && damageControl ? "DIVERT" : null,
        5: docked ? "REPAIR" : null,
      });
      const status = docked
        ? "STARBASE TECHNICIANS READY"
        : !damageControl
          ? "DAMAGE CONTROL INOPERATIVE"
          : s.energy < 750
            ? "LOW ENERGY: CANNOT BOOST"
            : "DAMAGE CONTROL CREW READY";
      this.screen.printAt(14, 3, status.padEnd(26), Color.LightCyan, Color.Black);

      const choice = await this.waitMenu();
      if (choice.kind === "timer") {
        await this.timerEvent();
        if (this.game.isOver) return;
        continue;
      }
      if (choice.fn === 1) return;
      if (choice.fn === 5) {
        await this.starbaseRepair();
        continue;
      }
      if (choice.fn === 3 || choice.fn === 4) {
        const system = await this.selectSystem(choice.fn === 4 ? 1 : 0);
        if (system === null) continue;
        if (choice.fn === 3) await this.present(this.game.boost(system));
        else {
          const result = this.game.divert(system);
          await this.present(result.events);
        }
      }
    }
  }

  /** Lines 9040-9300: pick a system on the damage control panel. */
  private async selectSystem(mode: 0 | 1): Promise<SystemId | null> {
    this.controls.setKeys({ 1: "CANCEL" });
    this.screen.printAt(17 - mode, 43, chr(17), Color.White, Color.Black);
    this.screen.printAt(14, 3, `SELECT SYSTEM (${chr(27)}${chr(18)}${chr(26)})`.padEnd(26), Color.White, Color.Black);
    let index = 0;
    for (;;) {
      markDamageSlot(this.screen, index, true);
      const key = await this.readKey((k) => ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter"].includes(k.name));
      markDamageSlot(this.screen, index, false);
      if (key.fn === 1) return null;
      const left = index >= 4;
      if (key.name === "ArrowUp" && index % 4 > 0) index--;
      else if (key.name === "ArrowDown" && index % 4 < 3) index++;
      else if (key.name === "ArrowLeft" && !left) index += 4;
      else if (key.name === "ArrowRight" && left) index -= 4;
      else if (key.name === "Enter") {
        const slot = DAMAGE_SLOTS[index]!;
        // Divert only works on systems that are not damaged (line 9400).
        if (mode === 1 && this.s.damage[slot.system - 1]! < 0) {
          void this.sfx.dud();
          continue;
        }
        return slot.system;
      }
    }
  }

  /** Lines 3700-3920. */
  private async starbaseRepair(): Promise<void> {
    this.controls.keysOff();
    this.bridge.clearPanel();
    const estimate = this.game.repairEstimate();
    if (estimate === null) {
      this.say(16, `${LAFORGE}All systems functional.`);
      await this.pause();
      return;
    }
    this.say(14, `${LAFORGE}Captain, starbase repair techn-`);
    this.say(15, "icians are standing by to effect repairs to the ");
    this.say(16, "Enterprise. Estimated time needed to complete");
    this.say(17, `repairs is ${(Math.floor(estimate * 100) / 100).toFixed(2)} stardates.`);
    this.say(18, "Speaking freely, Captain, my past experiences", 34);
    this.say(19, "with starbase technicians have shown a tendency");
    this.say(20, "to underestimate when it comes to starships.");
    this.say(22, `Starbase ${starbaseNumber(this.s.quadrant.row, this.s.quadrant.col)} is requesting your approval,`, 34);
    this.say(23, "Sir. Will you authorize the repair? (Y/N)");
    const key = await this.readKey((k) => /^[yYnN]$/.test(k.name));
    if (key.name.toLowerCase() !== "y") return;
    this.bridge.clearPanel();
    this.say(14, `${LAFORGE}I'll notify them immediately!`);
    await this.present(this.game.repairAtStarbase());
    await this.pause();
  }

  // ================================================== status and orders

  /** 003.BAS lines 2140-2280: mission status. */
  private async missionStatus(): Promise<void> {
    const s = this.s;
    this.controls.keysOff();
    this.bridge.clearPanel();
    const destroyed = s.enemiesTotal - s.enemiesLeft;
    let row = 16;
    if (destroyed > 0) {
      row = 14;
      this.say(14, `${WORF}We have destroyed ${destroyed} enemy`);
      this.say(15, `ship${destroyed > 1 ? "s" : ""} during our mission.`);
    }
    if (s.starbasesLeft > 0) {
      this.say(row, `${DATA}Starbase${s.starbasesLeft > 1 ? "s" : ""} reporting ${s.enemiesLeft} Romulan`);
      this.say(row + 1, `warbird${s.enemiesLeft > 1 ? "s" : ""} in this part of the galaxy.`);
    } else {
      this.say(row, `${DATA}No starbases in range.`);
    }
    this.say(row + 2, `${RIKER}We have ${fixed(s.deadline - s.stardate, 5, 1).trim()} stardates left`);
    this.say(row + 3, "to complete our mission.");
    this.say(row + 4, `${LAFORGE}Captain, Starfleet regulations `);
    this.say(row + 5, "allow us to exceed the maximum safe-warp limit ");
    this.say(row + 6, "of five, under the circumstances. To save time, we");
    this.say(row + 7, "should use low speeds ONLY if we're low on energy.");
    await this.pause();
  }

  /** 003.BAS lines 1900-2130: briefing and orders. */
  private async orders(): Promise<void> {
    const s = this.s;
    this.controls.keysOff();
    this.bridge.clearPanel();
    this.say(14, `(_${chr(186)}${chr(219)}S.F._BRIEFING:_CLASSIFIED${chr(219).repeat(2)}*SENIOR_STAFF*${chr(219).repeat(2)}${chr(186)}_)`, COL, Color.Cyan);
    [
      "          cc:Capt./Enterprise NCC-1701 (D)",
      "  After a failed attempt at interstellar peace ",
      "with the Romulans, on stardate 48020, the Romulan",
      "empire committed an act of aggression against the",
      "Federation when the U.S.S. Yamato was attacked ",
      "while defending an outpost near the Neutral Zone ",
      "by three Romulan Warbirds. Since then, sensors ",
      "have revealed a massive encroachment of Romulan",
      "vessels into Federation space.",
    ].forEach((line, i) => this.say(15 + i, line));
    await this.pause();
    this.bridge.clearPanel();
    this.say(14, `(_${chr(186)}${chr(219)}${chr(219)}SUB-SPACE_MESSAGE:${chr(219)}${chr(219)}MISSION_ORDERS${chr(219).repeat(8)}${chr(186)}_)`, COL, Color.Cyan);
    [
      "   We estimate the Romulans will reach Starfleet",
      `headquarters on stardate ${s.deadline.toFixed(1)}. Your orders `,
      "are to destroy all Romulan vessels in your region",
      "of space before then. We cannot send you any",
      "help. Half the fleet has already been deployed",
      "on similiar missions. It is vital they all,includ-",
      "ing the Enterprise, succeed in intercepting and ",
      "stopping the attack. ",
      `                 --- Starfleet Command; SD:${fixed(s.startStardate - 0.5, 7, 1)}`,
    ].forEach((line, i) => this.say(15 + i, line));
    await this.pause();
  }

  // ================================================================ abort

  /** Lines 4540-4720. */
  private async abort(): Promise<SessionEnd | null> {
    this.bridge.clearPanel();
    this.say(15, `${TROI}Captain, I sense you're stressed.`);
    this.say(16, "I think this mission is too much for you. Perhaps");
    this.say(17, "some shore leave. You can always return later.");
    this.controls.setKeys({ 1: "  NO  ", 10: "  YES " });
    let choice = await this.controls.waitMenu(null);
    if (choice.kind !== "key" || choice.fn === 1) return null;

    this.bridge.clearPanel();
    this.say(15, `${RIKER}The Excelsior is standing by.`);
    this.say(16, "We will be transfering our orders to them if you");
    this.say(17, "decide to abort the mission. Do you want a new");
    this.say(18, "assignment now or would you rather retire for the");
    this.say(19, "moment and return later to another mission, Sir?");
    this.controls.setKeys({ 1: "NeverM", 5: "  NEW ", 10: " QUIT " });
    choice = await this.controls.waitMenu(null);
    if (choice.kind !== "key" || choice.fn === 1) return null;
    if (choice.fn === 5) return { kind: "newGame" };
    this.game.resign();
    return this.gameOver();
  }

  // ================================================= events -> the screen

  /** Show what the engine reported, in order, the way the original did. */
  async present(events: GameEvent[]): Promise<void> {
    let repairHeader = false;
    for (const event of events) {
      if (event.type !== "systemRepaired") repairHeader = false;
      await this.presentOne(event, () => {
        const first = !repairHeader;
        repairHeader = true;
        return first;
      });
    }
    this.syncTimer();
    if (!this.game.isOver) this.drawMap();
  }

  private async presentOne(e: GameEvent, firstRepair: () => boolean): Promise<void> {
    const s = this.s;
    const stb = starbaseNumber(s.quadrant.row, s.quadrant.col);
    switch (e.type) {
      case "missionStart":
        this.bridge.drawEmptyMap();
        await this.warpAnimation(9, 4);
        this.panel(14, `${RIKER}Our new mission begins in the`, `${e.quadrant} quadrant.`);
        await this.wait();
        return;

      case "warpEngaged": {
        this.bridge.clearPanel();
        if (e.impulse) this.say(17, `${CRUSHER}Engaging impulse engines`);
        else this.say(17, `${CRUSHER}Course laid in. Engaging warp ${e.velocity}`);
        this.say(18, `for ${e.destination} on your mark, Sir.`);
        await this.wait(90);
        this.bridge.clearPanel();
        this.bridge.drawEmptyMap();
        drawInfoPanel(this.screen);
        infoTitle(this.screen, e.impulse ? "IMPULSE ENGINES ENGAGED" : `WARP FACTOR: ${e.velocity}`);
        this.screen.printAt(17, 47, `DESTINATION:${chr(177)}${e.destination}`, Color.White, Color.Black);
        this.screen.printAt(21, 55, "ENGAGE....", Color.LightGreen, Color.Black);
        if (e.impulse) await this.impulseAnimation();
        else await this.warpAnimation(e.velocity, 1);
        return;
      }

      case "enteredQuadrant":
        this.panel(17, `${DATA}Now entering `, `quadrant ${e.quadrant}.`);
        await this.wait();
        return;

      case "starbaseInProximity":
        this.panel(14, `${DATA}Captain, sensors show starbase ${e.number}`, "is in proximity.");
        if (s.enemiesHere <= 0) this.bridge.showPicture(starbasePicture(e.number, false));
        await this.pause();
        return;

      case "docked":
        this.panel(14, `${DATA}Captain, we have successfully`, `docked with starbase ${e.number} .`);
        if (s.enemiesHere <= 0) this.bridge.showPicture(starbasePicture(e.number, true));
        return;

      case "stillDocked":
        this.panel(15, `${DATA}Captain, we are still docked.`);
        return;

      case "shieldsDroppedForDocking":
        this.say(16, "Shields dropped for docking.");
        await this.pause();
        return;

      case "undocked":
        if (s.starbasesHere > 0) this.bridge.showPicture(starbasePicture(stb, false));
        else this.bridge.stars();
        return;

      case "enemiesDetected": {
        const count = e.count === 2 ? "two" : e.count === 3 ? "three" : "a";
        this.panel(14, `${WORF}Sensors have picked up ${count}`);
        this.say(15, `Romulan warbird${e.count > 1 ? "s" : ""}${e.decloaking ? " decloaking" : ""} in the quadrant.`);
        this.bridge.showPicture("i");
        await this.controls.pause(1);
        if (e.docked) {
          this.say(17, `${RIKER}Battle stations! Notify`);
          this.say(18, `starbase ${e.starbase} of their presence, Lieutenant.`);
        } else {
          this.say(17, `${RIKER}Red Alert!!!`);
        }
        await this.sfx.redAlert();
        return;
      }

      case "shieldsLow":
        void this.sfx.shieldsLow();
        this.say(21, `${WORF}Shields extremely low, Captain.`);
        await this.wait();
        return;

      case "attackingFirst":
        this.panel(14, `${WORF}They're attacking first!!!`);
        await this.pause();
        return;

      case "systemRepaired":
        if (firstRepair()) this.panel(14, LAFORGE);
        this.say(15, `${systemName(e.system)} repair completed.`);
        await this.pause();
        return;

      case "systemDamaged":
        if (e.cause === "random") {
          this.panel(14, `${LAFORGE}${systemName(e.system)} damaged.`);
          await this.wait();
        } else {
          this.panel(15, `${LAFORGE}${systemName(e.system)}`, "damaged by the hit.");
          await this.pause();
        }
        if (e.system === System.ShortRangeSensors) this.drawMap();
        return;

      case "warpEnginesDamaged":
        this.say(15, "They won't be back on-line for a while. Until");
        this.say(16, "then we'll have minimal travel capabilities.");
        this.say(17, "With only impulse engines, travel will be time");
        this.say(18, "consuming. If there's a starbase in proximity");
        this.say(19, "I suggest we make use of it, Captain.    ---- ");
        await this.wait(60);
        return;

      case "systemImproved":
        this.panel(14, `${LAFORGE}${systemName(e.system)}`, "state of repair improved.");
        await this.pause();
        return;

      case "navigationBlocked": {
        const what = { starbase: " the starbase", star: " a star", planet: " a planet", vessel: " another vessel" }[e.obstacle];
        this.drawMap();
        this.panel(14, `${DATA}Sir, we cannot navigate the`, `Enterprise through${what}.`, `Warp engines disengaged at sector ${sector(e.sector)}.`);
        await this.pause();
        return;
      }

      case "galaxyEdge":
        this.panel(14, `${RIKER}You attempted to cross over`, "Federation Space & beyond the galactic perimeter.", "Sir, Starfleet did not authorized such an action.");
        this.say(18, `${DATA}Enterprise halted in quadrant `);
        this.say(19, `${e.quadrant}, sector ${sector(e.sector)}.`);
        await this.pause();
        return;

      case "enemiesMoved":
        this.drawMap();
        return;

      case "phasersFired":
        this.panel(18, `${WORF}Firing phasers at${e.targets > 1 ? " all " : " "}enemy target${e.targets > 1 ? "s" : ""}...`);
        await this.pause();
        await this.sfx.phaser();
        return;

      case "phasersOutOfRange":
        this.panel(18, `${WORF}Phasers out of range. Sensors`, `read no damage to enemy vessel at ${sector(e.sector)}.`);
        await this.pause();
        return;

      case "phaserHit":
        this.panel(18, `${WORF}${e.damage} unit hit to vessel at sector ${sector(e.sector)}.`);
        if (e.remaining > 0) {
          this.say(20, `Sensors show ${e.remaining} units remaining.`);
          await this.pause();
        }
        return;

      case "noTargets":
        this.panel(14, `${WORF}No enemy targets in sight.`, "Sensors show no effects to the quadrant.");
        this.say(17, `${RIKER}Sir, we really should conserve our`);
        this.say(18, "energy. It's pointless to be firing into space.");
        await this.pause();
        return;

      case "wouldFireOnStarbase":
        this.panel(14, `${WORF}Sir, we would be firing on Starbase ${e.number}!`);
        this.say(16, `${RIKER}Delay that order, lieutenant.`);
        this.say(17, "Captain, there is no threat here.");
        await this.pause();
        return;

      case "torpedoLaunched":
        await this.sfx.impact();
        return;

      case "torpedoPosition":
        if (this.torpedoAt) this.bridge.drawCell("empty", this.torpedoAt);
        this.bridge.drawTorpedo(e.position, e.enemy);
        this.torpedoAt = e.position;
        await this.controls.delay(90);
        return;

      case "torpedoMissed":
        this.clearTorpedo();
        this.panel(16, `${WORF}${e.enemy ? "Their torpedo missed" : "Photon torpedo missed"} and self-destructed`, "at quadrant border.");
        await this.pause();
        return;

      case "torpedoHitPlanet":
        this.clearTorpedo();
        this.panel(15, `${WORF}Torpedo disintegrated into`, `planet's atmosphere at ${sector(e.sector)}.`);
        await this.pause();
        return;

      case "torpedoHitStar":
        this.clearTorpedo();
        this.panel(15, `${WORF}Star at ${sector(e.sector)} absorbed torpedo energy.`);
        await this.pause();
        return;

      case "enemyCriticalDamage":
        this.clearTorpedo();
        void this.sfx.beep();
        this.panel(18, `${WORF}Critical damage to Warbird at ${sector(e.sector)}.`);
        await this.pause();
        return;

      case "explosion":
        this.clearTorpedo();
        await this.explosion(e.at);
        return;

      case "enemyDestroyed": {
        this.clearTorpedo();
        this.drawMap();
        if (!e.quadrantSecured) await this.sfx.smallExplosion();
        if (e.quadrantSecured) {
          this.panel(15, `${WORF}Quadrant secured.`);
        } else if (e.cause === "phaser") {
          this.panel(18, `${WORF}Enemy ship destroyed!`);
        } else {
          this.panel(15, `${WORF}${e.cause === "ownTorpedo" ? "The Romulan ship has destroyed its own!" : "Romulan vessel destroyed!"}`);
        }
        await this.pause();
        return;
      }

      case "starbaseHit": {
        this.clearTorpedo();
        void this.sfx.starbaseHit();
        this.panel(14, `${DATA}${e.weapon === "phaser" ? "Phaser" : "Torpedo"} damage to starbase ${e.number}.`, `Their shields are at ${e.shieldsPercent}%.`);
        if (e.distress) {
          this.say(16, `${CRUSHER}Captain, starbase ${e.number} has issued a`);
          this.say(17, "distress signal. They report they cannot with-");
          this.say(18, "stand anymore damage. ");
        } else {
          this.say(16, `${CRUSHER}Message from starbase ${e.number}.`);
        }
        this.say(19, e.enemyFire ? "They're asking us for assistance." : "They're asking why we're attacking.");
        if (e.riker) this.say(20, `${RIKER}${e.riker === "outOfMind" ? "Are you out of your mind!" : "Captain! What the hell are you doing?!"}`);
        await this.wait(60);
        return;
      }

      case "starbaseDestroyed":
        this.drawMap();
        this.panel(14, `${WORF}Starbase destroyed!`);
        if (e.byPlayer) {
          this.say(16, `${DATA}Sir, I fail to see the logic in...`);
          this.say(17, `${RIKER}You're damn right it's illogical!`);
        }
        if (e.relieved) {
          this.say(18, `${RIKER}I'm relieving you of command...`);
          await this.pause();
          return;
        }
        this.say(18, `${DR_CRUSHER}Those were innocent people!`);
        if (e.notifyStarfleet) this.say(19, `${RIKER}I'll have to notify Starfleet.`);
        await this.wait(45);
        return;

      case "enemyArmingWeapons":
        this.panel(14, `${WORF}Romulan at ${sector(e.sector)} arming their weapons!`);
        return;

      case "enemyTorpedoFired":
        void this.sfx.impact();
        this.say(15, "They're firing photon torpedoes....");
        this.say(17, `${RIKER}Brace for impact!!!`);
        return;

      case "enterpriseHitByTorpedo":
        this.clearTorpedo();
        void this.sfx.impact();
        this.say(18, `${e.damage} unit hit on Enterprise!`, COL, Color.LightRed);
        return;

      case "disruptorsPowering":
        this.panel(15, `${WORF}They're powering up their disruptors!`);
        if (s.condition === "docked" || s.docked) {
          await this.sfx.disruptor();
          return;
        }
        this.say(17, `${RIKER}Brace yourselves!`);
        await this.wait(3);
        return;

      case "starbaseShieldsEnterprise":
        this.say(18, `${CRUSHER}Starbase shields the Enterprise.`);
        await this.pause();
        return;

      case "enterpriseHit":
        if (e.minimal) {
          void this.sfx.weakHit();
          this.panel(17, `${WORF}Minimal damage from sector ${sector(e.from)}.`);
        } else {
          void this.sfx.impact();
          this.panel(17, `${WORF}${e.damage} unit hit on Enterprise`, `from sector ${sector(e.from)}.`);
        }
        return;

      case "shieldsStatus":
        this.say(20, `${DATA}Shields now at ${e.percent.toFixed(1)} %.`);
        await this.pause();
        return;

      case "warpCoreBreach":
        void this.sfx.alarm();
        this.panel(14, `${DATA}Sensors show a warpcore breach`, `at ${sector(e.sector)} is in progress.`);
        await this.pause();
        return;

      case "starbaseShieldsHolding":
        this.say(20, `${CRUSHER}Starbase shields holding.`);
        this.say(22, `${WORF}All decks reporting no damage.`);
        await this.wait(60);
        return;

      case "hullBreach":
        await this.hullBreach();
        return;

      case "timePasses":
        void this.sfx.timePasses();
        this.bridge.clearPanel();
        drawInfoPanel(this.screen);
        this.screen.printAt(21, 48, `NOW AT STARDATE ${fixed(e.stardate, 7, 1)}`, Color.LightGreen, Color.Black);
        await this.wait(3);
        return;

      case "reserveExhausted":
        this.panel(15, `${ENGINEERING}  RESERVE ENERGY EXHAUSTED!`, "REROUTING SHIELD ENERGY TO RESERVES.");
        await this.pause();
        return;

      case "lowEnergy":
        if (e.critical) void this.sfx.warning();
        this.panel(14, `${LAFORGE}Captain, the ships dilithium`, "crystals are nearly exhausted!", "We need to get to a starbase immediately.");
        this.say(17, "For now, the distance, coordinates and warp");
        this.say(18, "factors must be reconfigured to work with");
        this.say(19, "the remaining energy. We're risking being ");
        this.say(20, "stranded in space. May I remind the captain that");
        this.say(21, "high warp velocities consume vast energy.");
        await this.pause();
        if (e.shieldsPercent !== null) {
          this.panel(14, `${CRUSHER}Sir, deflector room acknowledges`, `${e.shieldsPercent}% of remaining energy presently`, "deployed to shields. Our reserve energy");
          this.say(17, "supply is extremely low, Captain.");
          void this.sfx.lowEnergy();
          await this.pause();
        }
        return;

      case "reserveLowShieldControlDamaged":
        this.bridge.clearPanel();
        drawInfoPanel(this.screen);
        infoTitle(this.screen, `${COMPUTER} WARNING`);
        infoLines(this.screen, "ENERGY RESERVES", "DANGEROUSLY LOW");
        await this.wait();
        infoLines(this.screen, "REPAIR SHIELD CONTROL", "ALLOT RESERVE POWER");
        void this.sfx.warning();
        await this.wait(20);
        return;

      case "insufficientEnergy":
        void this.sfx.insufficientEnergy();
        this.panel(14, `${COMPUTER}INSUFFICIENT ENERGY AVAILABLE.`);
        this.say(15, "SHIELD CONTROL IS PRESENTLY INCAPABLE OF");
        this.say(16, "CROSS-CIRCUITING TO RESERVE INTERFACE.");
        this.say(17, "INCAPABLE OF COMPLETING MANEUVERS. ALL VITAL");
        this.say(18, "SYSTEMS ON EMERGENCY POWER.");
        if (e.rerouted) {
          await this.wait(90);
          return;
        }
        this.say(21, "EMERGENCY DISTRESS SIGNAL BEING SENT OUT... ");
        await this.wait(60);
        this.panel(15, `${LAFORGE}Sir, our dilithium crystals are`, "exhausted, completely. We aren't going anywhere.", "We have only enough for life-support.");
        this.say(19, `${RIKER}We were unable to fulfill our duty.`);
        this.say(20, "We must abort the mission....");
        await this.wait(60);
        return;

      case "deadlineNear":
        void this.sfx.beep();
        this.panel(14, `${RIKER}Sir, our deadline is in ${e.stardatesLeft} stardate${e.stardatesLeft > 1 ? "s" : ""}.`);
        await this.wait();
        return;

      case "starbaseRepaired":
        this.drawMap();
        return;

      case "gameOver":
        this.controls.keysOff();
        return;
    }
  }

  private clearTorpedo(): void {
    if (this.torpedoAt) {
      this.bridge.drawCell(this.s.sectors[this.torpedoAt.row - 1]?.[this.torpedoAt.col - 1] ?? "empty", this.torpedoAt);
      this.torpedoAt = null;
    }
  }

  // ============================================================ animations

  /** Lines 10930-10980: warp streaks on the viewer while the engines run. */
  private async warpAnimation(velocity: number, distance: number): Promise<void> {
    const seconds = Math.floor(distance + 2 / velocity) + 1;
    const sound = this.sfx.warp(velocity, distance, seconds);
    const end = performance.now() + seconds * 1000;
    while (performance.now() < end) {
      this.bridge.warpFrame(velocity);
      await this.controls.delay(40);
    }
    await sound;
    this.bridge.stars();
  }

  /** Lines 11190-11260. */
  private async impulseAnimation(): Promise<void> {
    void this.sfx.impulse(0.5);
    for (let i = 0; i <= 30; i++) {
      this.bridge.impulseFrame(i / 30);
      await this.controls.delay(40);
    }
    this.bridge.stars();
  }

  /** Lines 11060-11090 and 11340-11410. */
  private async explosion(at: "enemy" | "starbase"): Promise<void> {
    if (at === "starbase" && this.s.starbase === null) this.bridge.showPicture(starbasePicture(starbaseNumber(this.s.quadrant.row, this.s.quadrant.col), false));
    const sound = this.sfx.bigExplosion();
    const end = performance.now() + 3000;
    while (performance.now() < end) {
      this.bridge.explosionFrame(at);
      await this.controls.delay(60);
    }
    for (let i = 0; i < 5; i++) {
      this.bridge.flashViewer(Math.random() < 0.5);
      await this.controls.delay(80);
    }
    await sound;
    this.bridge.stars();
    if (this.s.enemiesHere <= 0 && this.s.starbasesHere > 0) {
      this.bridge.showPicture(starbasePicture(starbaseNumber(this.s.quadrant.row, this.s.quadrant.col), this.s.condition === "docked"));
    }
  }

  /** Lines 360-520: shields collapse, the hull breaks. */
  private async hullBreach(): Promise<void> {
    this.controls.keysOff();
    this.bridge.clearPanel();
    drawInfoPanel(this.screen);
    infoTitle(this.screen, `${COMPUTER}${chr(177)}EMERGENCY${chr(177)}ALERT`);
    const lines = [
      ["SHIELDS COLLAPSED     ", null],
      [null, `HULL BREACH DECK ${Math.floor(Math.random() * 25 + 10)}   `],
      ["MAIN SYSTEMS FAILURE  ", null],
      [null, "LIFE SUPPORT FAILING  "],
      ["WARP CORE BREACH IMMI-", null],
      [null, "NENT - EVACUATE SHIP *"],
    ] as const;
    for (let i = 0; i < 12; i++) {
      const [first, second] = lines[i % lines.length]!;
      if (first) this.screen.printAt(20, 49, first, Color.LightRed, Color.Black);
      if (second) this.screen.printAt(21, 49, second, Color.LightRed, Color.Black);
      await this.sfx.breachAlarm();
    }
    this.screen.printAt(20, 49, " ".repeat(22), Color.Black, Color.Black);
    this.screen.printAt(21, 49, " ".repeat(22), Color.Black, Color.Black);
    this.say(23, `[${TROI}The crew's in a panic, Captain!!]`);
    await this.controls.delay(3000);
    this.screen.fillBox(0, 0, 639, 399, Color.White);
    await this.sfx.breachEnd();
  }
}

