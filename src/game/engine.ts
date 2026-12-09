import {
  BOOST_ENERGY,
  ENERGY_UNIT,
  GRID,
  MAX_ENERGY,
  MAX_TORPEDOES,
  quadrantName,
  starbaseNumber,
  System,
  TORPEDO_ENERGY,
  type SystemId,
} from "./constants";
import { computeCourse, courseStep, distance } from "./course";
import {
  cellAt,
  createGameState,
  decodeQuadrant,
  getGalaxy,
  livingEnemies,
  newEnemyEnergy,
  populateQuadrant,
  randomEmptySector,
  roundCoord,
  saveQuadrant,
  setCell,
  setGalaxy,
  setRecord,
} from "./galaxy";
import { int, randomCoord, type Rng } from "./rng";
import type { Coord, GameEvent, GameOverReason, GameState } from "./types";

/** What the original's TORP$ said about the weapon in flight. */
type Weapon = "playerTorpedo" | "enemyTorpedo" | "warpCoreBreach" | "playerPhaser" | "enemyPhaser";

/** Did a rule run to the end, or did the original jump straight back to the command menu? */
type Flow = "continue" | "interrupted";

/** Real-time event the UI should schedule while waiting at a menu (ON TIMER in the original). */
export interface TimerRequest {
  kind: "enemyFire" | "enemyMove" | "idle";
  seconds: number;
}

export type TravelMode = { kind: "warp"; factor: number } | { kind: "impulse" };

/** Shield and energy split, in units of 200 energy (the bars of the shield panel). */
export interface ShieldSplit {
  shields: number;
  reserve: number;
  consumed: number;
}

/**
 * The game rules. Every action returns the events it caused, in order; the
 * UI turns them into messages, sounds and animations. All randomness comes
 * from the Rng passed in, so a seeded Rng replays a game exactly.
 */
export class Game {
  readonly state: GameState;
  private events: GameEvent[] = [];
  private timerRequest: TimerRequest | null = null;

  constructor(
    private readonly rng: Rng,
    state?: GameState,
  ) {
    this.state = state ?? createGameState(rng);
  }

  /** Current real-time event to schedule, if any. */
  get timer(): TimerRequest | null {
    return this.timerRequest;
  }

  get isOver(): boolean {
    return this.state.gameOver !== null;
  }

  // ======================================================== public actions

  /** Enter the first quadrant (line 1130-1150). Shields start at 6000, reserve at 4000. */
  startMission(): GameEvent[] {
    return this.run(() => {
      const s = this.state;
      this.emit({ type: "missionStart", quadrant: quadrantName(s.quadrant.row, s.quadrant.col) });
      s.energy = 4000;
      s.shields = 6000;
      this.enterNewQuadrant();
    });
  }

  /**
   * Move the ship (navigation panel, lines 6380-6870 and 1980-2600).
   * Course is 1-8 and distance 1-9 sectors (impulse) or quadrants (warp).
   */
  navigate(course: number, distanceInput: number, mode: TravelMode): GameEvent[] {
    return this.run(() => {
      const s = this.state;
      let warpDistance: number;
      let velocity: number;
      if (mode.kind === "impulse" || s.damage[System.WarpEngines - 1]! < 0) {
        s.stardate += 0.01 * distanceInput;
        warpDistance = int(distanceInput) / 10;
        velocity = 1;
      } else {
        warpDistance = distanceInput;
        velocity = Math.min(9, Math.max(1, int(mode.factor)));
      }
      this.travel(course, warpDistance, velocity);
    });
  }

  /** Units of 200 energy available for phasers (RES in the phaser panel). */
  phaserUnits(): number {
    return int(this.state.energy / ENERGY_UNIT);
  }

  /** Fire phasers with a number of 200-energy units (lines 8560-8650, 2760-2930). */
  firePhasers(units: number): GameEvent[] {
    return this.run(() => this.phasers(Math.max(0, Math.min(units, this.phaserUnits(), 50))));
  }

  /** Fire a photon torpedo. Course is given as a whole number (1-8) and tenths (0-9). */
  fireTorpedo(whole: number, tenths: number): GameEvent[] {
    return this.run(() => {
      const s = this.state;
      if (s.torpedoes <= 0) return;
      // Fix: the original flew courses with tenths of 5 or more one course too low.
      let course = int(whole) + int(tenths) / 10;
      if (course < 1 || course >= 9) course = int(this.rng.next() * 7 + 1);
      s.energy -= TORPEDO_ENERGY;
      s.torpedoes -= 1;
      this.emit({ type: "torpedoLaunched" });
      this.trackTorpedo({ ...s.sector }, course, "playerTorpedo", -1);
    });
  }

  /** Current shield panel bars. */
  shieldSplit(): ShieldSplit {
    const shields = int(this.state.shields / ENERGY_UNIT);
    const reserve = int(this.state.energy / ENERGY_UNIT);
    return { shields, reserve, consumed: Math.abs(int(50 - (reserve + shields))) };
  }

  /**
   * Move energy between reserve and shields (lines 7400-7620). `shields` is
   * the new number of 200-energy units in the shields; whatever is left of
   * the 50 units goes to the reserve.
   */
  setShields(shields: number): GameEvent[] {
    return this.run(() => {
      const s = this.state;
      const split = this.shieldSplit();
      const total = split.shields + split.reserve;
      const newShields = Math.max(0, Math.min(int(shields), total));
      const truncS = s.shields - split.shields * ENERGY_UNIT;
      const truncE = s.energy - split.reserve * ENERGY_UNIT;
      s.shields = truncS + newShields * ENERGY_UNIT;
      s.energy = truncE + (total - newShields) * ENERGY_UNIT;
    });
  }

  /** Can engineering boost a system right now? (line 8890) */
  canBoost(): boolean {
    return this.state.damage[System.DamageControl - 1]! >= 0 && this.state.energy > 1.1 * BOOST_ENERGY && !this.state.docked;
  }

  /** Spend 500 energy to repair a system by 2.5-3.4 (line 9320). */
  boost(system: SystemId): GameEvent[] {
    return this.run(() => {
      if (!this.canBoost()) return;
      const s = this.state;
      s.damage[system - 1] = s.damage[system - 1]! + int(this.rng.next() * 10) / 10 + BOOST_ENERGY / ENERGY_UNIT;
      s.energy -= BOOST_ENERGY;
    });
  }

  /**
   * Take power from a working system: it loses 2.5 repair points and the
   * reserve gains 250-349 energy (line 9400). Returns false when the system
   * is damaged and cannot be diverted.
   */
  divert(system: SystemId): { ok: boolean; events: GameEvent[] } {
    const s = this.state;
    if (s.damage[system - 1]! < 0 || s.damage[System.DamageControl - 1]! < 0) return { ok: false, events: [] };
    const events = this.run(() => {
      s.damage[system - 1] = s.damage[system - 1]! - BOOST_ENERGY / ENERGY_UNIT;
      s.energy += int(100 * this.rng.next() + BOOST_ENERGY / 2);
      if (int(s.energy + s.shields) > MAX_ENERGY) s.energy = int(MAX_ENERGY - s.shields);
    });
    return { ok: true, events };
  }

  /**
   * Starbase repair estimate in stardates (lines 3710-3730), or null when
   * all systems work.
   */
  repairEstimate(): number | null {
    const damaged = this.state.damage.filter((d) => d < 0).length;
    if (damaged === 0) return null;
    let time = damaged * 0.1 + this.state.repairDelay;
    if (time >= 1) time = 0.9;
    return time;
  }

  /** Accept the starbase repair (lines 3850-3890). */
  repairAtStarbase(): GameEvent[] {
    return this.run(() => {
      const s = this.state;
      const estimate = this.repairEstimate();
      if (estimate === null || !s.docked) return;
      for (let i = 0; i < 8; i++) if (s.damage[i]! < 0) s.damage[i] = 0;
      // Fix: the original subtracted 1 here, so a repair could move the stardate back.
      // The repair takes the estimate plus up to 0.9 extra (LaForge's warning).
      s.stardate += estimate + int(this.rng.next() * 10) / 10;
      this.emit({ type: "starbaseRepaired" });
      this.idleTick();
    });
  }

  /**
   * Checks made every time the main command panel opens (lines 5770-5980):
   * energy bookkeeping, warnings, deadline and condition.
   */
  commandPanelCheck(): GameEvent[] {
    return this.run(() => {
      const s = this.state;
      if (s.condition === "docked") {
        s.energy = MAX_ENERGY;
        s.shields = 0;
      }
      // Fix: the original set shields 9000 / reserve 1000 here, whatever the split was.
      if (s.shields > MAX_ENERGY) s.shields = MAX_ENERGY;
      if (s.energy + s.shields > MAX_ENERGY) s.energy = MAX_ENERGY - s.shields;
      if (s.energy < 0) this.maneuverEnergy();
      if (s.shields < 0) s.shields = 0;
      if (s.energy + s.shields < 1000) this.lowEnergyWarning();
      if (s.energy < MAX_ENERGY * 0.1 && s.damage[System.ShieldControl - 1]! < 0) {
        this.emit({ type: "reserveLowShieldControlDamaged" });
      }
      if (s.deadline - s.stardate <= 10) {
        this.emit({ type: "deadlineNear", stardatesLeft: int(s.deadline - s.stardate) });
      }
      this.updateCondition();
    });
  }

  /** The real-time event fired (ON TIMER). Call when the requested timer runs out. */
  timerFired(kind: TimerRequest["kind"]): GameEvent[] {
    return this.run(() => {
      if (kind === "idle") this.idleTick();
      else if (kind === "enemyMove") this.moveEnemies();
      else this.enemyTorpedoAttack();
    });
  }

  /** Quit the mission from the abort menu. */
  resign(): GameEvent[] {
    return this.run(() => this.endGame("resigned"));
  }

  /**
   * Long range scan of the 3x3 quadrants around the ship (lines 2700-2740).
   * Scanned quadrants are added to the galactic record. Values outside the
   * galaxy are null.
   */
  longRangeScan(): (number | null)[][] {
    const s = this.state;
    const rows: (number | null)[][] = [];
    for (let r = s.quadrant.row - 1; r <= s.quadrant.row + 1; r++) {
      const line: (number | null)[] = [];
      for (let c = s.quadrant.col - 1; c <= s.quadrant.col + 1; c++) {
        if (r < 1 || r > GRID || c < 1 || c > GRID) {
          line.push(null);
          continue;
        }
        const value = getGalaxy(s, { row: r, col: c });
        setRecord(s, value, { row: r, col: c });
        line.push(value);
      }
      rows.push(line);
    }
    return rows;
  }

  /** Course Generating Computer: course and distance to every enemy (lines 4940-5240). */
  courseToEnemies(): { slot: number; sector: Coord; course: number; distance: number; energyPercent: number }[] {
    const s = this.state;
    return livingEnemies(s).map(({ enemy, index }) => {
      const sector = { row: enemy.row, col: enemy.col };
      const { course, distance: dist } = computeCourse(s.sector, sector);
      return { slot: index + 1, sector, course, distance: dist, energyPercent: int((enemy.energy / MAX_ENERGY) * 100) };
    });
  }

  /** Final rating, 0-9999 (004.BAS line 190). */
  rating(): number {
    const s = this.state;
    const elapsed = s.stardate === s.startStardate ? 1 : s.stardate - s.startStardate;
    const value = int((10000 * (s.enemiesTotal - s.enemiesLeft)) / (s.deadline - s.startStardate) + elapsed);
    return Math.max(0, Math.min(9999, value));
  }

  // ====================================================== action wrapper

  private run(action: () => void): GameEvent[] {
    this.events = [];
    if (!this.isOver) {
      action();
      if (!this.isOver) this.checkEndConditions();
      if (!this.isOver) this.fuelCheck();
    }
    const events = this.events;
    this.events = [];
    return events;
  }

  private emit(event: GameEvent): void {
    this.events.push(event);
  }

  private endGame(reason: GameOverReason): void {
    if (this.state.gameOver) return;
    this.state.gameOver = { reason };
    this.timerRequest = null;
    this.emit({ type: "gameOver", reason });
  }

  private checkEndConditions(): void {
    const s = this.state;
    if (s.enemiesLeft <= 0) this.endGame("won");
    else if (s.stardate > s.deadline) this.endGame("timeUp");
  }

  // ============================================================ quadrants

  /** Arrive in a new quadrant (lines 1080-1160 and 1270-1600). */
  private enterNewQuadrant(): void {
    const s = this.state;
    setRecord(s, getGalaxy(s));
    s.repairDelay = 0.5 * this.rng.next();
    s.condition = "green";
    s.newMission = false;

    const counts = decodeQuadrant(getGalaxy(s));
    s.enemiesHere = counts.enemies;
    s.starbasesHere = counts.starbases;
    s.bodiesHere = counts.bodies;

    if (s.stardate !== s.startStardate) this.repairReports();

    if (s.starbasesHere > 0) {
      this.emit({ type: "starbaseInProximity", number: starbaseNumber(s.quadrant.row, s.quadrant.col) });
      s.starbaseShields = int(this.rng.next() * 3 + 2);
    }

    populateQuadrant(s, this.rng);
    if (s.enemiesHere > 0) this.redAlert(false);
    this.checkDocking();
    if (this.enemiesAttackFirst() === "interrupted" || this.isOver) return;
    this.quadrantIdleCheck();
  }

  /** Line 1560: start the idle timer when the quadrant is clear. */
  private quadrantIdleCheck(): void {
    const s = this.state;
    if (s.enemiesHere <= 0) {
      s.idleCount = 0;
      this.timerRequest = { kind: "idle", seconds: int(this.rng.next() * 40 + 40) };
    }
  }

  /** Enemy ships detected (lines 1310-1370 and 830-920). */
  private redAlert(decloaking: boolean): void {
    const s = this.state;
    this.emit({
      type: "enemiesDetected",
      count: s.enemiesHere,
      decloaking,
      docked: s.condition === "docked",
      starbase: starbaseNumber(s.quadrant.row, s.quadrant.col),
    });
    if (s.condition !== "docked") s.condition = "red";
    this.timerRequest = { kind: "enemyFire", seconds: int(this.rng.next() * 10 + 20) };
    if (s.shields < 2000 && s.condition !== "docked") this.emit({ type: "shieldsLow" });
  }

  /** Line 3660: on arrival the Romulans may attack first. */
  private enemiesAttackFirst(): Flow {
    const s = this.state;
    if (int(this.rng.next() * 9) > 3 || s.enemiesHere <= 0 || s.startStardate === s.stardate) return "continue";
    this.emit({ type: "attackingFirst" });
    if (int(this.rng.last() * 3) === 2) return this.enemyTorpedoAttack();
    return this.disruptorAttack();
  }

  /** Check the 3x3 sectors around the ship for a starbase (lines 4300-4390). */
  private checkDocking(): void {
    const s = this.state;
    let found = false;
    for (let r = s.sector.row - 1; r <= s.sector.row + 1 && !found; r++) {
      for (let c = s.sector.col - 1; c <= s.sector.col + 1 && !found; c++) {
        if (roundCoord(r) < 1 || roundCoord(r) > GRID || roundCoord(c) < 1 || roundCoord(c) > GRID) continue;
        if (cellAt(s, roundCoord(r), roundCoord(c)) === "starbase") found = true;
      }
    }

    if (found) {
      s.docked = true;
      s.energy = MAX_ENERGY;
      s.torpedoes = MAX_TORPEDOES;
      if (s.condition === "docked") {
        this.emit({ type: "stillDocked" });
      } else {
        this.emit({ type: "docked", number: starbaseNumber(s.quadrant.row, s.quadrant.col) });
      }
      s.condition = "docked";
      // Docking resets the bonus of over-repaired systems; damage stays.
      for (let i = 0; i < 8; i++) if (s.damage[i]! >= 0) s.damage[i] = 0;
      this.emit({ type: "shieldsDroppedForDocking" });
      s.shields = 0;
      s.energy = MAX_ENERGY;
      return;
    }

    s.docked = false;
    if (s.enemiesHere > 0) {
      s.condition = "red";
      return;
    }
    if (s.condition === "docked") this.emit({ type: "undocked" });
    s.condition = s.energy < MAX_ENERGY * 0.1 ? "yellow" : "green";
  }

  private updateCondition(): void {
    const s = this.state;
    if (s.condition === "docked") {
      s.energy = MAX_ENERGY;
      s.shields = 0;
      return;
    }
    if (s.enemiesHere > 0) s.condition = "red";
    else s.condition = s.energy < MAX_ENERGY * 0.1 ? "yellow" : "green";
  }

  // =========================================================== navigation

  /** Lines 1980-2600. `warpDistance` is W1 (quadrants, or sectors/10 for impulse). */
  private travel(course: number, warpDistance: number, velocity: number): void {
    const s = this.state;
    const steps = warpDistance >= 1 ? int(warpDistance * 8) : int(warpDistance * 10);

    // The Romulans move first and may open fire, which cancels the move.
    this.moveEnemies();
    if (this.enemyResponse("other") === "interrupted" || this.isOver) return;
    s.repairStep = warpDistance >= 1 ? 1 : warpDistance;

    setCell(s, int(s.sector.row), int(s.sector.col), "empty");
    const { dRow, dCol } = courseStep(course);
    const start = { ...s.sector };
    let row = s.sector.row;
    let col = s.sector.col;

    for (let i = 1; i <= steps; i++) {
      row += dRow;
      col += dCol;
      if (row < 1 || row >= 9 || col < 1 || col >= 9) {
        this.crossQuadrant(start, steps, dRow, dCol, warpDistance, velocity);
        return;
      }
      const cell = cellAt(s, int(row), int(col));
      if (cell !== "empty") {
        row = int(row - dRow);
        col = int(col - dCol);
        s.sector = { row, col };
        this.emit({ type: "navigationBlocked", obstacle: obstacleName(cell), sector: { row, col } });
        if (warpDistance >= 1) this.chargeWarp((i - 1) / 8, velocity);
        this.arriveInSector();
        return;
      }
    }
    s.sector = { row: int(row), col: int(col) };
    this.arriveInSector();
  }

  /**
   * Time and energy of a warp trip (line 1240): distance / velocity stardates
   * and 10 * velocity * distance energy, distance in quadrants.
   */
  private chargeWarp(quadrants: number, velocity: number): void {
    const s = this.state;
    s.stardate += quadrants / velocity;
    s.energy = int(s.energy - int(10 * (velocity * quadrants)));
  }

  /** Lines 2360-2400: the ship stops inside the current quadrant. */
  private arriveInSector(): void {
    const s = this.state;
    setCell(s, s.sector.row, s.sector.col, "ship");
    this.maneuverEnergy();
    if (s.stardate > s.deadline) {
      this.endGame("timeUp");
      return;
    }
    this.checkDocking();
    if (s.enemiesHere <= 0) this.quadrantIdleCheck();
  }

  /** Lines 2420-2600: the ship leaves the quadrant. */
  private crossQuadrant(start: Coord, steps: number, dRow: number, dCol: number, warpDistance: number, velocity: number): void {
    const s = this.state;
    const oldQuadrant = { ...s.quadrant };
    const x = 8 * s.quadrant.row + start.row + steps * dRow;
    const y = 8 * s.quadrant.col + start.col + steps * dCol;
    let qRow = int(x / 8);
    let qCol = int(y / 8);
    let sRow = int(x - qRow * 8);
    let sCol = int(y - qCol * 8);
    if (sRow === 0) {
      qRow -= 1;
      sRow = 8;
    }
    if (sCol === 0) {
      qCol -= 1;
      sCol = 8;
    }

    let edge = false;
    if (qRow < 1) [edge, qRow, sRow] = [true, 1, 1];
    if (qRow > 8) [edge, qRow, sRow] = [true, 8, 8];
    if (qCol < 1) [edge, qCol, sCol] = [true, 1, 1];
    if (qCol > 8) [edge, qCol, sCol] = [true, 8, 8];

    s.quadrant = { row: qRow, col: qCol };
    s.sector = { row: sRow, col: sCol };

    if (edge) {
      s.stardate += 0.1;
      this.emit({ type: "galaxyEdge", quadrant: quadrantName(qRow, qCol), sector: { ...s.sector } });
      if (s.stardate > s.startStardate + s.missionLength) {
        this.endGame("timeUp");
        return;
      }
    }

    if (qRow === oldQuadrant.row && qCol === oldQuadrant.col) {
      // Stopped at the edge of the same quadrant; the old cell may be taken.
      if (cellAt(s, sRow, sCol) !== "empty") s.sector = randomEmptySector(s, this.rng);
      if (warpDistance >= 1) this.chargeWarp(warpDistance, velocity);
      this.arriveInSector();
      return;
    }

    s.stardate += 1;
    this.maneuverEnergy();
    const destination = quadrantName(qRow, qCol);
    this.emit({ type: "warpEngaged", impulse: warpDistance < 1, velocity, destination });
    this.chargeWarp(warpDistance, velocity);
    this.emit({ type: "enteredQuadrant", quadrant: destination });
    this.enterNewQuadrant();
  }

  /** Line 2620: negative reserve energy is taken from the shields. */
  private maneuverEnergy(): void {
    const s = this.state;
    if (s.energy >= 0) return;
    if (s.damage[System.ShieldControl - 1]! < -0.5 && s.condition !== "docked") {
      this.outOfEnergy();
      return;
    }
    this.emit({ type: "reserveExhausted" });
    s.shields += s.energy;
    s.energy = 0;
    if (s.shields <= 0) s.shields = 0;
  }

  // ============================================================== combat

  private phasers(units: number): void {
    const s = this.state;
    if (units <= 0) return;

    if (s.enemiesHere < 1 && s.starbasesHere > 0) {
      if (int(this.rng.next() * 10) > 5) {
        this.starbaseHit("playerPhaser");
      } else {
        this.emit({ type: "wouldFireOnStarbase", number: starbaseNumber(s.quadrant.row, s.quadrant.col) });
      }
      return;
    }

    s.energy -= units * ENERGY_UNIT;
    let power = units * ENERGY_UNIT;
    if (s.enemiesHere < 1) {
      this.emit({ type: "noTargets" });
      return;
    }

    this.emit({ type: "phasersFired", targets: s.enemiesHere });
    // Fix: the original weakened the shot when shield control (D(7)) was
    // damaged; damaged phaser control is what should do that.
    if (s.damage[System.PhaserControl - 1]! < 0) power *= this.rng.next();

    for (let i = 0; i < 3; i++) {
      const enemy = s.enemies[i]!;
      if (enemy.energy <= 0) continue;
      const pos = { row: enemy.row, col: enemy.col };
      let hit = int(((power * 5) / distance(pos, s.sector)) * (5 - s.enemiesHere));
      if (hit >= 6500) hit = int(3000 * this.rng.next() + 4000);
      if (hit <= enemy.energy / 25) {
        this.emit({ type: "phasersOutOfRange", sector: pos });
        continue;
      }
      enemy.energy -= hit;
      this.emit({ type: "phaserHit", sector: pos, damage: hit, remaining: Math.max(0, int(enemy.energy)) });
      if (enemy.energy <= 0) {
        enemy.energy = 0;
        s.enemiesHere -= 1;
        s.enemiesLeft -= 1;
        setCell(s, pos.row, pos.col, "empty");
        const secured = s.enemiesHere <= 0;
        if (secured) this.emit({ type: "explosion", at: "enemy" });
        this.emit({ type: "enemyDestroyed", sector: pos, cause: "phaser", quadrantSecured: secured });
        setGalaxy(s, getGalaxy(s) - 100);
        setRecord(s, getGalaxy(s));
        if (secured) this.quadrantIdleCheck();
        if (s.enemiesLeft <= 0) {
          this.endGame("won");
          return;
        }
      }
    }
    this.enemyResponse("other");
  }

  /**
   * Fly a torpedo from `origin` along `course` (lines 3010-3540).
   * `shooter` is the enemy slot that fired, or -1 for the Enterprise.
   */
  private trackTorpedo(origin: Coord, course: number, weapon: Weapon, shooter: number): void {
    const s = this.state;
    const { dRow, dCol } = courseStep(course);
    const enemyFire = weapon === "enemyTorpedo";
    let row = origin.row;
    let col = origin.col;

    for (;;) {
      row += dRow;
      col += dCol;
      const r = roundCoord(row);
      const c = roundCoord(col);
      if (r <= 0 || r >= 9 || c <= 0 || c >= 9) {
        this.emit({ type: "torpedoMissed", enemy: enemyFire });
        this.enemyResponse(enemyFire ? "enemyTorpedo" : "other");
        return;
      }
      const cell = cellAt(s, r, c);
      if (cell === "empty") {
        this.emit({ type: "torpedoPosition", position: { row: r, col: c }, enemy: enemyFire });
        continue;
      }
      if (cell === "enemy") {
        this.torpedoHitsEnemy(row, col, weapon);
        return;
      }
      if (cell === "ship") {
        this.torpedoHitsEnterprise(shooter);
        return;
      }
      if (cell === "planet") {
        this.emit({ type: "torpedoHitPlanet", sector: { row: r, col: c } });
        this.enemyResponse(enemyFire ? "enemyTorpedo" : "other");
        return;
      }
      if (cell === "star") {
        this.emit({ type: "torpedoHitStar", sector: { row: r, col: c } });
        this.enemyResponse(enemyFire ? "enemyTorpedo" : "other");
        return;
      }
      this.starbaseHit(weapon);
      return;
    }
  }

  /** Lines 3110-3240. Row and column are the torpedo's exact (possibly fractional) position. */
  private torpedoHitsEnemy(row: number, col: number, weapon: Weapon): void {
    const s = this.state;
    const r = roundCoord(row);
    const c = roundCoord(col);

    if (int(this.rng.next() * 9) < 5) {
      // Fix: the original compared the torpedo's exact position, so with a
      // fractional course the enemy was always destroyed outright.
      const index = s.enemies.findIndex((e) => e.energy > 0 && e.row === r && e.col === c);
      if (index >= 0) {
        const enemy = s.enemies[index]!;
        enemy.energy = int(enemy.energy / int(this.rng.next() * 3 + 2));
        this.emit({ type: "enemyCriticalDamage", sector: { row: r, col: c } });
        if (enemy.energy >= 0.01 * MAX_ENERGY) {
          this.enemyResponse(weapon === "enemyTorpedo" ? "enemyTorpedo" : "other");
          return;
        }
      }
    }
    this.destroyEnemyAt(r, c, weapon === "enemyTorpedo" ? "ownTorpedo" : weapon === "warpCoreBreach" ? "warpCoreBreach" : "torpedo");
    if (this.isOver) return;
    this.enemyResponse(weapon === "enemyTorpedo" ? "enemyTorpedo" : "other");
  }

  /** Lines 3170-3240 and 3490: remove an enemy ship and update the counts. */
  private destroyEnemyAt(r: number, c: number, cause: "torpedo" | "ownTorpedo" | "warpCoreBreach"): void {
    const s = this.state;
    s.enemiesHere -= 1;
    setCell(s, r, c, "empty");
    const secured = s.enemiesHere <= 0;
    if (secured) this.emit({ type: "explosion", at: "enemy" });
    this.emit({ type: "enemyDestroyed", sector: { row: r, col: c }, cause, quadrantSecured: secured });
    if (secured) this.quadrantIdleCheck();
    s.enemiesLeft -= 1;
    if (s.enemiesLeft <= 0) {
      this.endGame("won");
      return;
    }
    // Fix: the original zeroes enemy slot 3 when it cannot find the ship by its rounded position.
    const index = s.enemies.findIndex((e) => e.energy > 0 && e.row === r && e.col === c);
    if (index >= 0) s.enemies[index]!.energy = 0;
    if (s.enemiesHere > 3 || s.enemiesHere < 0) s.enemiesHere = 0;
    saveQuadrant(s);
  }

  /** Lines 3550-3590: an enemy torpedo hits the Enterprise. */
  private torpedoHitsEnterprise(shooter: number): void {
    const s = this.state;
    const enemy = s.enemies[shooter];
    const hit = enemy ? int(enemy.energy / 3) : 0;
    s.shields -= hit;
    if (enemy) enemy.energy -= hit / 3;
    this.emit({ type: "enterpriseHitByTorpedo", damage: hit });
    if (this.afterHit(hit, -1) === "interrupted" || this.isOver) return;
    this.moveEnemies();
  }

  /** Lines 3300-3490: a torpedo or phaser hits the starbase. */
  private starbaseHit(weapon: Weapon): void {
    const s = this.state;
    const number = starbaseNumber(s.quadrant.row, s.quadrant.col);
    s.starbaseShields -= 1;
    const enemyFire = weapon === "enemyTorpedo" || weapon === "enemyPhaser";

    if (s.starbaseShields > 0) {
      this.emit({
        type: "starbaseHit",
        number,
        weapon: weapon === "playerPhaser" || weapon === "enemyPhaser" ? "phaser" : "torpedo",
        shieldsPercent: int(24 * s.starbaseShields + 4),
        distress: s.starbaseShields <= 1,
        enemyFire,
        riker: s.enemiesHere <= 0 ? (s.starbaseShields > 1 ? "outOfMind" : "whatTheHell") : null,
      });
      return;
    }

    this.emit({ type: "explosion", at: "starbase" });
    if (s.starbase) setCell(s, s.starbase.row, s.starbase.col, "empty");
    s.starbase = null;
    s.starbasesHere -= 1;
    s.starbasesLeft -= 1;
    if (s.condition === "docked") s.condition = s.enemiesHere > 0 ? "red" : "green";
    s.docked = false;

    // Fix: the original condition (K9 > ST-T0-T9) was always true, so this
    // ending never happened. Destroying the last starbase yourself ends it.
    const byPlayer = weapon === "playerTorpedo" || weapon === "playerPhaser";
    const relieved = byPlayer && s.starbasesLeft <= 0;
    this.emit({
      type: "starbaseDestroyed",
      byPlayer,
      relieved,
      notifyStarfleet: !relieved && s.enemiesHere > 0,
    });
    if (relieved) {
      this.endGame("relieved");
      return;
    }
    saveQuadrant(s);
    this.enemyResponse(weapon === "enemyTorpedo" ? "enemyTorpedo" : "other");
  }

  /** Lines 3940-3950: how the Romulans answer an action. */
  private enemyResponse(cause: "enemyTorpedo" | "other"): Flow {
    const s = this.state;
    if (s.enemiesHere <= 0 || this.isOver) return "continue";
    if (cause === "enemyTorpedo") {
      this.moveEnemies();
      return "continue";
    }
    const roll = int(this.rng.next() * 9 + 1);
    if (roll === 5) {
      this.moveEnemies();
      return "continue";
    }
    if (roll > 5) return this.enemyTorpedoAttack();
    return this.disruptorAttack();
  }

  /** Lines 10610-10870: one Romulan fires a photon torpedo. */
  private enemyTorpedoAttack(): Flow {
    const s = this.state;
    if (s.enemiesHere <= 0) {
      this.idleTick();
      return "continue";
    }
    // Fix: the original picked INT(RND*(K3-1)+1), so with 2 or 3 ships the last
    // one never fired. Any living ship can fire now.
    const living = livingEnemies(s);
    const pick = living[int(this.rng.next() * living.length)];
    const shooter = pick ? pick.index : -1;
    const enemy = pick?.enemy;
    if (!enemy || enemy.energy < 100) {
      if (s.enemies.every((e) => e.energy < 100)) this.timerRequest = { kind: "enemyMove", seconds: 45 };
      return "continue";
    }

    const from = { row: enemy.row, col: enemy.col };
    this.emit({ type: "enemyArmingWeapons", sector: from });
    enemy.energy -= 100;
    const target = s.starbasesHere > 0 && s.starbase ? s.starbase : s.sector;
    let { course } = computeCourse(from, target);
    const odds = int(this.rng.next() * 10);
    if (odds > 7) course += this.rng.last() * 0.1 + 0.1;
    if (odds < 3) course -= this.rng.last() * 0.1 + 0.1;
    this.emit({ type: "enemyTorpedoFired" });

    // Courses wrap around: 0.9 is the same direction as 8.9.
    if (course < 1) course += 8;
    if (course >= 9) course -= 8;
    this.trackTorpedo(from, course, "enemyTorpedo", shooter);
    return "interrupted";
  }

  /** Lines 3960-4200: the Romulans fire disruptors. */
  private disruptorAttack(): Flow {
    const s = this.state;
    if (s.docked) {
      this.emit({ type: "disruptorsPowering" });
      this.emit({ type: "starbaseShieldsEnterprise" });
      if (int(this.rng.next() * 10) > 6) {
        this.starbaseHit("enemyPhaser");
        return "interrupted";
      }
      return "continue";
    }

    this.emit({ type: "disruptorsPowering" });
    for (let i = 0; i < 3; i++) {
      const enemy = s.enemies[i]!;
      if (enemy.energy <= 0) {
        if (int(this.rng.next() * 10) <= 3) this.moveEnemies();
        continue;
      }
      const from = { row: enemy.row, col: enemy.col };
      let hit: number;
      if (int(this.rng.next() * 5) === 3) {
        hit = 0.01 * enemy.energy;
      } else {
        hit = int((enemy.energy / distance(from, s.sector)) * this.rng.next() + 1000);
        if (hit > MAX_ENERGY / 2) hit = (MAX_ENERGY / 2) * this.rng.next();
        else if (int(this.rng.last() * 10) === this.rng.next() * 10) hit = 100;
      }
      s.shields -= hit;
      enemy.energy -= int(hit / 2);
      const burnedOut = enemy.energy <= 0 ? i : -1;

      if (hit <= 100) {
        this.emit({ type: "enterpriseHit", damage: int(hit), from, minimal: true });
        if (s.shields < 0) s.shields = 100;
      } else {
        this.emit({ type: "enterpriseHit", damage: int(hit), from, minimal: false });
      }
      if (this.afterHit(hit, burnedOut) === "interrupted" || this.isOver) return "interrupted";
    }
    return "continue";
  }

  /**
   * Lines 4080-4180: shields after a hit, possible system damage, and the
   * warp core breach of an enemy that spent all its energy.
   */
  private afterHit(hit: number, burnedOut: number): Flow {
    const s = this.state;
    if (s.shields <= 0) {
      if (s.condition !== "docked") {
        this.emit({ type: "hullBreach" });
        this.endGame("destroyed");
        return "interrupted";
      }
      s.shields = 0;
      s.energy = MAX_ENERGY;
      this.emit({ type: "starbaseShieldsHolding" });
      if (int(this.rng.next() * 10) > 5) this.moveEnemies();
      return "interrupted";
    }

    this.emit({ type: "shieldsStatus", percent: (s.shields / MAX_ENERGY) * 100 });
    let systemHit = false;
    if (hit >= 500 && !(this.rng.next() > 0.6 || hit / s.shields <= 0.02)) {
      const system = randomCoord(this.rng) as SystemId;
      s.damage[system - 1] = s.damage[system - 1]! - hit / s.shields - 0.5 * this.rng.next();
      this.emit({ type: "systemDamaged", system, cause: "hit" });
      systemHit = system !== System.ShortRangeSensors;
    }
    if (!systemHit && int(this.rng.next() * 10) <= 3) this.moveEnemies();

    if (burnedOut >= 0) {
      const enemy = s.enemies[burnedOut]!;
      const sector = { row: enemy.row, col: enemy.col };
      this.emit({ type: "warpCoreBreach", sector });
      enemy.energy = 0;
      this.destroyEnemyAt(sector.row, sector.col, "warpCoreBreach");
      if (!this.isOver) this.enemyResponse("other");
      return "interrupted";
    }
    return "continue";
  }

  /** Line 3600: every living Romulan jumps to a random empty sector. */
  private moveEnemies(): void {
    const s = this.state;
    const living = livingEnemies(s);
    if (living.length === 0) return;
    for (const { enemy } of living) {
      setCell(s, enemy.row, enemy.col, "empty");
      const pos = randomEmptySector(s, this.rng);
      enemy.row = pos.row;
      enemy.col = pos.col;
      setCell(s, pos.row, pos.col, "enemy");
    }
    this.emit({ type: "enemiesMoved" });
  }

  // ======================================================= time and repairs

  /** Lines 2070-2210: repairs in progress, and random damage or improvement. */
  private repairReports(): void {
    const s = this.state;
    for (let i = 0; i < 8; i++) {
      if (s.damage[i]! >= 0) continue;
      s.damage[i] = s.damage[i]! + s.repairStep;
      if (s.damage[i]! > -0.1 && s.damage[i]! < 0) {
        s.damage[i] = -0.1;
        continue;
      }
      if (s.damage[i]! < 0) continue;
      this.emit({ type: "systemRepaired", system: (i + 1) as SystemId });
    }
    if (this.rng.next() > 0.2) return;

    const system = randomCoord(this.rng) as SystemId;
    if (this.rng.next() >= 0.6) {
      s.damage[system - 1] = s.damage[system - 1]! + this.rng.next() * 3 + 1;
      this.emit({ type: "systemImproved", system });
    } else {
      s.damage[system - 1] = s.damage[system - 1]! - (this.rng.next() * 5 + 1);
      this.emit({ type: "systemDamaged", system, cause: "random" });
      if (system === System.WarpEngines) this.emit({ type: "warpEnginesDamaged" });
    }
  }

  /** Lines 9660-9730: time passes while the quadrant is quiet. */
  private idleTick(): void {
    const s = this.state;
    if (s.enemiesHere > 0 || s.startStardate === s.stardate) return;
    s.idleCount += 1;
    if (s.idleCount > int(this.rng.next() * 3)) {
      this.enemyDecloaks();
      return;
    }
    s.stardate += 0.1;
    this.emit({ type: "timePasses", stardate: s.stardate });
    if (s.enemiesLeft <= 0) {
      this.endGame("won");
      return;
    }
    if (s.condition !== "docked") this.repairReports();
    if (s.energy + s.shields < 9000) s.energy += 1000;
    else s.energy = MAX_ENERGY - s.shields;
  }

  /** Lines 11270-11310: a Romulan warbird decloaks in the quadrant. */
  private enemyDecloaks(): void {
    const s = this.state;
    const pos = randomEmptySector(s, this.rng);
    s.enemiesHere = 1;
    setGalaxy(s, getGalaxy(s) + 100);
    s.enemiesLeft += 1;
    s.enemiesTotal += 1;
    s.enemies[0] = { row: pos.row, col: pos.col, energy: newEnemyEnergy(this.rng) };
    setCell(s, pos.row, pos.col, "enemy");
    setRecord(s, getGalaxy(s));
    this.redAlert(true);
    s.idleCount = 0;
  }

  // ================================================================ energy

  /** Lines 1830-1970: total energy below 1000. */
  private lowEnergyWarning(): void {
    const s = this.state;
    const total = s.energy + s.shields;
    if (total >= 1000) return;
    const shieldsPercent = s.shields >= s.energy && total > 0 ? int((s.shields / total) * 100) - 1 : null;
    this.emit({ type: "lowEnergy", critical: total < 500, shieldsPercent });
  }

  /** Lines 1600-1710: is there enough energy to go on? */
  private fuelCheck(): void {
    const s = this.state;
    const total = s.shields + s.energy;
    const stuck =
      total <= 0 ||
      (s.shields > s.energy &&
        s.energy === 0 &&
        s.damage[System.ShieldControl - 1]! < -1 &&
        s.damage[System.DamageControl - 1]! < 0);
    if (!stuck) return;
    this.outOfEnergy();
  }

  /** Lines 1620-1710. */
  private outOfEnergy(): void {
    const s = this.state;
    if (s.condition === "docked") {
      s.energy = MAX_ENERGY;
      s.shields = 0;
      return;
    }
    const total = s.shields + s.energy;
    if (
      total > 0 &&
      (s.damage[System.ShieldControl - 1]! > -1 || s.damage[System.DamageControl - 1]! >= 0)
    ) {
      s.shields += s.energy;
      s.energy = 0;
      this.emit({ type: "insufficientEnergy", rerouted: true });
      return;
    }
    this.emit({ type: "insufficientEnergy", rerouted: false });
    this.endGame("stranded");
  }
}

function obstacleName(cell: string): "starbase" | "star" | "planet" | "vessel" {
  if (cell === "starbase") return "starbase";
  if (cell === "star") return "star";
  if (cell === "planet") return "planet";
  return "vessel";
}
