import { ENEMY_ENERGY_BASE, GRID, MAX_ENERGY, MAX_TORPEDOES } from "./constants";
import { int, randomCoord, type Rng } from "./rng";
import type { Cell, Coord, Enemy, GameState } from "./types";

/** Split a galaxy value into its parts: enemies*100 + starbases*10 + bodies. */
export function decodeQuadrant(value: number): { enemies: number; starbases: number; bodies: number } {
  const enemies = int(value * 0.01);
  const starbases = int(value * 0.1) - 10 * enemies;
  const bodies = value - 100 * enemies - 10 * starbases;
  return { enemies, starbases, bodies };
}

export function emptySectors(): Cell[][] {
  return Array.from({ length: GRID }, () => Array<Cell>(GRID).fill("empty"));
}

export function emptyEnemies(): Enemy[] {
  return [0, 1, 2].map(() => ({ row: 0, col: 0, energy: 0 }));
}

/** A new enemy's energy: INT(S9*45 + 1000*RND). */
export function newEnemyEnergy(rng: Rng): number {
  return int(ENEMY_ENERGY_BASE * 45 + 1000 * rng.next());
}

/**
 * Set up a new game (002.BAS): stardates, deadline, the galaxy with its
 * enemies, starbases and bodies, and the ship's starting position.
 */
export function createGameState(rng: Rng): GameState {
  const stardate = 48020 + int(rng.next() * 25 + 25) / 10;
  let missionLength = 25 + int(rng.next() * 10);

  let quadrant: Coord = { row: randomCoord(rng), col: randomCoord(rng) };
  const sector: Coord = { row: randomCoord(rng), col: randomCoord(rng) };

  const galaxy: number[][] = [];
  let enemiesLeft = 0;
  let starbasesLeft = 0;
  for (let i = 0; i < GRID; i++) {
    const row: number[] = [];
    for (let j = 0; j < GRID; j++) {
      let enemies = 0;
      const r = rng.next();
      if (r > 0.98) enemies = 3;
      else if (r > 0.95) enemies = 2;
      else if (r > 0.8) enemies = 1;
      enemiesLeft += enemies;
      let starbases = 0;
      if (rng.next() > 0.96) {
        starbases = 1;
        starbasesLeft++;
      }
      row.push(enemies * 100 + starbases * 10 + randomCoord(rng));
    }
    galaxy.push(row);
  }
  if (enemiesLeft > missionLength / 2) missionLength = enemiesLeft * 2 + int(rng.next() * 10);

  // Make sure there is at least one starbase: put it where the ship is, add an
  // enemy there if it has fewer than two, and move the ship somewhere else.
  if (starbasesLeft === 0) {
    const g = galaxy[quadrant.row - 1] as number[];
    if ((g[quadrant.col - 1] ?? 0) < 200) {
      g[quadrant.col - 1] = (g[quadrant.col - 1] ?? 0) + 100;
      enemiesLeft++;
    }
    starbasesLeft = 1;
    g[quadrant.col - 1] = (g[quadrant.col - 1] ?? 0) + 10;
    quadrant = { row: randomCoord(rng), col: randomCoord(rng) };
  }

  return {
    stardate,
    startStardate: stardate,
    missionLength,
    deadline: stardate + missionLength,
    energy: MAX_ENERGY,
    shields: 0,
    torpedoes: MAX_TORPEDOES,
    damage: Array<number>(8).fill(0),
    galaxy,
    record: Array.from({ length: GRID }, () => Array<number>(GRID).fill(0)),
    enemiesLeft,
    enemiesTotal: enemiesLeft,
    starbasesLeft,
    quadrant,
    sector,
    sectors: emptySectors(),
    enemies: emptyEnemies(),
    enemiesHere: 0,
    starbasesHere: 0,
    bodiesHere: 0,
    starbase: null,
    starbaseShields: 0,
    condition: "none",
    docked: false,
    repairDelay: 0,
    repairStep: 0,
    idleCount: 0,
    newMission: true,
    gameOver: null,
  };
}

// ---------------------------------------------------------------- sector grid

/** Round a (possibly fractional) coordinate like the original's INT(z + .5). */
export function roundCoord(value: number): number {
  return int(value + 0.5);
}

export function inQuadrant(row: number, col: number): boolean {
  return row >= 1 && row <= GRID && col >= 1 && col <= GRID;
}

export function cellAt(state: GameState, row: number, col: number): Cell {
  if (!inQuadrant(row, col)) return "empty";
  return state.sectors[row - 1]?.[col - 1] ?? "empty";
}

export function setCell(state: GameState, row: number, col: number, cell: Cell): void {
  if (!inQuadrant(row, col)) return;
  const line = state.sectors[row - 1];
  if (line) line[col - 1] = cell;
}

/** Pick random sectors until an empty one turns up (line 5260). */
export function randomEmptySector(state: GameState, rng: Rng): Coord {
  for (;;) {
    const row = randomCoord(rng);
    const col = randomCoord(rng);
    if (cellAt(state, row, col) === "empty") return { row, col };
  }
}

export function getGalaxy(state: GameState, q: Coord = state.quadrant): number {
  return state.galaxy[q.row - 1]?.[q.col - 1] ?? 0;
}

export function setGalaxy(state: GameState, value: number, q: Coord = state.quadrant): void {
  const row = state.galaxy[q.row - 1];
  if (row) row[q.col - 1] = value;
}

export function setRecord(state: GameState, value: number, q: Coord = state.quadrant): void {
  const row = state.record[q.row - 1];
  if (row) row[q.col - 1] = value;
}

/** Store the current quadrant's counts back into the galaxy and the record (line 3490). */
export function saveQuadrant(state: GameState): void {
  const value = state.enemiesHere * 100 + state.starbasesHere * 10 + state.bodiesHere;
  setGalaxy(state, value);
  setRecord(state, value);
}

/** Living enemy ships in the quadrant, with their slot index. */
export function livingEnemies(state: GameState): { enemy: Enemy; index: number }[] {
  return state.enemies.map((enemy, index) => ({ enemy, index })).filter(({ enemy }) => enemy.energy > 0);
}

/** Enemy slot at a sector, or -1. */
export function enemyAt(state: GameState, row: number, col: number): number {
  return state.enemies.findIndex((e) => e.energy > 0 && e.row === row && e.col === col);
}

/**
 * Fill the sector grid for the current quadrant (lines 1400-1520): the ship,
 * the enemies with fresh energy, the starbase and the celestial bodies.
 */
export function populateQuadrant(state: GameState, rng: Rng): void {
  state.sectors = emptySectors();
  state.enemies = emptyEnemies();
  state.starbase = null;
  setCell(state, state.sector.row, state.sector.col, "ship");

  for (let i = 0; i < state.enemiesHere && i < 3; i++) {
    const pos = randomEmptySector(state, rng);
    setCell(state, pos.row, pos.col, "enemy");
    state.enemies[i] = { row: pos.row, col: pos.col, energy: newEnemyEnergy(rng) };
  }
  if (state.starbasesHere >= 1) {
    const pos = randomEmptySector(state, rng);
    setCell(state, pos.row, pos.col, "starbase");
    state.starbase = pos;
  }
  // With fewer than 3 bodies the first is a star; otherwise the middle one is.
  // All other bodies are planets.
  const n = state.bodiesHere;
  for (let i = 1; i <= n; i++) {
    const pos = randomEmptySector(state, rng);
    const isStar = n < 3 ? i === 1 : i === int(n / 2);
    setCell(state, pos.row, pos.col, isStar ? "star" : "planet");
  }
}
