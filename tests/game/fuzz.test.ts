import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/engine";
import { SeededRng } from "../../src/game/rng";
import type { GameState } from "../../src/game/types";

/** Things that must always be true about the current quadrant. */
function checkInvariants(s: GameState): string | null {
  const cells = s.sectors.flat();
  const ships = cells.filter((c) => c === "ship").length;
  const enemyCells = cells.filter((c) => c === "enemy").length;
  const living = s.enemies.filter((e) => e.energy > 0);

  if (ships !== 1) return `expected 1 ship, found ${ships}`;
  if (s.sectors[s.sector.row - 1]?.[s.sector.col - 1] !== "ship") return `ship not at ${s.sector.row},${s.sector.col}`;
  if (living.length !== s.enemiesHere) return `enemiesHere ${s.enemiesHere} but ${living.length} living`;
  if (enemyCells !== s.enemiesHere) return `enemiesHere ${s.enemiesHere} but ${enemyCells} enemy cells`;
  for (const e of living) {
    if (s.sectors[e.row - 1]?.[e.col - 1] !== "enemy") return `enemy at ${e.row},${e.col} not on the map`;
  }
  const galaxyEnemies = s.galaxy.flat().reduce((sum, v) => sum + Math.floor(v / 100), 0);
  if (galaxyEnemies !== s.enemiesLeft) return `galaxy has ${galaxyEnemies} enemies, enemiesLeft ${s.enemiesLeft}`;
  const here = s.galaxy[s.quadrant.row - 1]![s.quadrant.col - 1]!;
  if (Math.floor(here / 100) !== s.enemiesHere) return `galaxy says ${Math.floor(here / 100)} enemies here, state ${s.enemiesHere}`;
  for (const v of [s.energy, s.shields, s.stardate, ...s.damage]) {
    if (!Number.isFinite(v)) return `non-finite value ${v}`;
  }
  return null;
}

describe("random play", () => {
  it("keeps the quadrant consistent over many random games", () => {
    const outcomes: Record<string, number> = {};
    for (let seed = 1; seed <= 300; seed++) {
      const game = new Game(new SeededRng(seed));
      const pick = new SeededRng(seed * 7919);
      const roll = (n: number) => Math.floor(pick.next() * n);
      game.startMission();

      for (let turn = 0; turn < 120 && !game.isOver; turn++) {
        game.commandPanelCheck();
        const action = roll(10);
        if (action < 3) game.navigate(roll(8) + 1, roll(9) + 1, roll(2) ? { kind: "impulse" } : { kind: "warp", factor: roll(9) + 1 });
        else if (action < 5) game.firePhasers(roll(game.phaserUnits() + 1));
        else if (action < 7) game.fireTorpedo(roll(8) + 1, roll(10));
        else if (action === 7) game.setShields(roll(game.shieldSplit().shields + game.shieldSplit().reserve + 1));
        else if (game.timer) game.timerFired(game.timer.kind);

        if (game.isOver) break; // the state after the final blow does not matter
        const problem = checkInvariants(game.state);
        if (problem) throw new Error(`seed ${seed}, turn ${turn}: ${problem}`);
      }
      const reason = game.state.gameOver?.reason ?? "running";
      outcomes[reason] = (outcomes[reason] ?? 0) + 1;
    }
    // Sanity: random play should end in more than one way.
    expect(Object.keys(outcomes).length).toBeGreaterThan(1);
  });
});
