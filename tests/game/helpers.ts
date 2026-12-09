import { Game } from "../../src/game/engine";
import { emptyEnemies } from "../../src/game/galaxy";
import { SeededRng, type Rng } from "../../src/game/rng";
import type { Cell, GameState } from "../../src/game/types";

/** Plays back the given numbers first, then continues with a seeded generator. */
export class QueueRng implements Rng {
  private readonly fallback: SeededRng;
  private previous = 0;

  constructor(
    private readonly queue: number[] = [],
    seed = 1,
  ) {
    this.fallback = new SeededRng(seed);
  }

  push(...values: number[]): void {
    this.queue.push(...values);
  }

  next(): number {
    this.previous = this.queue.length > 0 ? (this.queue.shift() as number) : this.fallback.next();
    return this.previous;
  }

  last(): number {
    return this.previous;
  }
}

const CELLS: Record<string, Cell> = {
  ".": "empty",
  E: "ship",
  K: "enemy",
  B: "starbase",
  "*": "star",
  o: "planet",
};

/**
 * Build a game whose current quadrant is drawn as 8 rows of 8 characters:
 * "." empty, "E" Enterprise, "K" Romulan, "B" starbase, "*" star, "o" planet.
 * Enemies get `enemyEnergy` each (in the order they appear, row by row).
 */
export function gameWithQuadrant(
  map: string[],
  options: { rng?: Rng; enemyEnergy?: number[]; state?: Partial<GameState> } = {},
): { game: Game; rng: Rng } {
  const rng = options.rng ?? new QueueRng();
  const game = new Game(new SeededRng(42));
  // Swap in the requested rng after setup so the galaxy layout stays fixed.
  (game as unknown as { rng: Rng }).rng = rng;
  const s = game.state;

  s.sectors = map.map((line) => [...line].map((ch) => CELLS[ch] ?? "empty"));
  s.enemies = emptyEnemies();
  s.starbase = null;
  let enemyCount = 0;
  let bodies = 0;
  let starbases = 0;
  map.forEach((line, r) =>
    [...line].forEach((ch, c) => {
      if (ch === "E") s.sector = { row: r + 1, col: c + 1 };
      if (ch === "K") {
        s.enemies[enemyCount] = { row: r + 1, col: c + 1, energy: options.enemyEnergy?.[enemyCount] ?? 9500 };
        enemyCount++;
      }
      if (ch === "B") {
        s.starbase = { row: r + 1, col: c + 1 };
        starbases++;
      }
      if (ch === "*" || ch === "o") bodies++;
    }),
  );

  const before = s.galaxy[s.quadrant.row - 1]![s.quadrant.col - 1]!;
  const beforeEnemies = Math.floor(before / 100);
  s.enemiesHere = enemyCount;
  s.starbasesHere = starbases;
  s.bodiesHere = bodies;
  s.galaxy[s.quadrant.row - 1]![s.quadrant.col - 1] = enemyCount * 100 + starbases * 10 + bodies;
  s.enemiesLeft += enemyCount - beforeEnemies;
  s.enemiesTotal = s.enemiesLeft;
  s.newMission = false;
  s.energy = 4000;
  s.shields = 6000;
  s.condition = enemyCount > 0 ? "red" : "green";
  s.starbaseShields = 3;
  s.stardate = s.startStardate + 1; // not the very first stardate
  Object.assign(s, options.state ?? {});
  return { game, rng };
}

/** The quadrant drawn back as text, for readable assertions. */
export function drawQuadrant(state: GameState): string[] {
  const chars: Record<Cell, string> = { empty: ".", ship: "E", enemy: "K", starbase: "B", star: "*", planet: "o" };
  return state.sectors.map((row) => row.map((c) => chars[c]).join(""));
}
