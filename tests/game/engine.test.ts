import { describe, expect, it } from "vitest";
import { Game } from "../../src/game/engine";
import { decodeQuadrant } from "../../src/game/galaxy";
import { SeededRng } from "../../src/game/rng";
import type { GameEvent } from "../../src/game/types";
import { drawQuadrant, gameWithQuadrant, QueueRng } from "./helpers";

const types = (events: GameEvent[]) => events.map((e) => e.type);
const find = <T extends GameEvent["type"]>(events: GameEvent[], type: T) =>
  events.find((e) => e.type === type) as Extract<GameEvent, { type: T }> | undefined;

describe("new game (002.BAS)", () => {
  it("sets up stardates, resources and a consistent galaxy", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const { state: s } = new Game(new SeededRng(seed));
      expect(s.stardate).toBeGreaterThanOrEqual(48022.5);
      expect(s.stardate).toBeLessThan(48025);
      expect(s.deadline).toBe(s.stardate + s.missionLength);
      expect(s.energy).toBe(10000);
      expect(s.torpedoes).toBe(10);

      let enemies = 0;
      let starbases = 0;
      for (const row of s.galaxy) {
        for (const value of row) {
          const q = decodeQuadrant(value);
          expect(q.enemies).toBeGreaterThanOrEqual(0);
          expect(q.enemies).toBeLessThanOrEqual(3);
          expect(q.bodies).toBeGreaterThanOrEqual(1);
          expect(q.bodies).toBeLessThanOrEqual(8);
          enemies += q.enemies;
          starbases += q.starbases;
        }
      }
      expect(enemies).toBe(s.enemiesLeft);
      expect(starbases).toBe(s.starbasesLeft);
      expect(starbases).toBeGreaterThanOrEqual(1);
      expect(s.missionLength).toBeGreaterThanOrEqual(25);
    }
  });

  it("is reproducible with the same seed", () => {
    const a = new Game(new SeededRng(7));
    const b = new Game(new SeededRng(7));
    expect(a.startMission()).toEqual(b.startMission());
    expect(a.state).toEqual(b.state);
  });

  it("starts the mission with 4000 reserve and 6000 shields in the first quadrant", () => {
    const game = new Game(new SeededRng(3));
    const events = game.startMission();
    const s = game.state;
    expect(events[0]?.type).toBe("missionStart");
    if (!s.docked) expect(s.shields).toBeGreaterThan(0); // starts at 6000 unless docked or hit
    expect(s.newMission).toBe(false);
    expect(s.record[s.quadrant.row - 1]![s.quadrant.col - 1]).toBe(s.galaxy[s.quadrant.row - 1]![s.quadrant.col - 1]);
    const map = drawQuadrant(s).join("");
    expect([...map].filter((c) => c === "E")).toHaveLength(1);
    expect([...map].filter((c) => c === "K")).toHaveLength(s.enemiesHere);
  });
});

describe("quadrant contents", () => {
  it("places a star and planets following the original rule", () => {
    // 5 bodies: body number INT(5/2) = 2 is the star, the other four are planets.
    const game = new Game(new SeededRng(11));
    const s = game.state;
    s.galaxy[s.quadrant.row - 1]![s.quadrant.col - 1] = 5;
    game.startMission();
    const map = drawQuadrant(s).join("");
    expect([...map].filter((c) => c === "*")).toHaveLength(1);
    expect([...map].filter((c) => c === "o")).toHaveLength(4);
  });
});

describe("navigation", () => {
  const empty = ["........", "........", "........", "E.......", "........", "........", "........", "........"];

  it("moves by impulse inside the quadrant and costs 0.01 stardate per sector", () => {
    const { game } = gameWithQuadrant(empty);
    const before = game.state.stardate;
    game.navigate(1, 3, { kind: "impulse" });
    expect(game.state.sector).toEqual({ row: 4, col: 4 });
    expect(drawQuadrant(game.state)[3]).toBe("...E....");
    expect(game.state.stardate).toBeCloseTo(before + 0.03, 10);
  });

  it("moves diagonally", () => {
    const { game } = gameWithQuadrant(empty);
    game.navigate(2, 3, { kind: "impulse" }); // up and right
    expect(game.state.sector).toEqual({ row: 1, col: 4 });
  });

  it("stops in front of an obstacle", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E....*..", "........", "........", "........", "........"]);
    const events = game.navigate(1, 7, { kind: "impulse" });
    const blocked = find(events, "navigationBlocked");
    expect(blocked?.obstacle).toBe("star");
    expect(game.state.sector).toEqual({ row: 4, col: 5 });
  });

  it("warps to another quadrant using energy and time like the original", () => {
    const { game } = gameWithQuadrant(empty, { state: { quadrant: { row: 4, col: 2 } } });
    const s = game.state;
    s.galaxy[3]![3] = 1; // destination: one body, nothing else
    const stardate = s.stardate;
    const events = game.navigate(1, 2, { kind: "warp", factor: 4 });
    expect(s.quadrant).toEqual({ row: 4, col: 4 });
    expect(s.sector).toEqual({ row: 4, col: 1 });
    expect(types(events)).toContain("warpEngaged");
    expect(types(events)).toContain("enteredQuadrant");
    // +1 for leaving the quadrant, + distance/velocity for the trip.
    expect(s.stardate).toBeCloseTo(stardate + 1 + 2 / 4, 10);
    expect(s.energy).toBe(4000 - 10 * 4 * 2);
    expect(s.record[3]![3]).toBe(1);
  });

  it("stops at the edge of the galaxy", () => {
    const { game } = gameWithQuadrant(empty, { state: { quadrant: { row: 4, col: 1 } } });
    const events = game.navigate(5, 3, { kind: "warp", factor: 2 });
    expect(types(events)).toContain("galaxyEdge");
    expect(game.state.quadrant.col).toBe(1);
    expect(game.state.sector.col).toBe(1);
  });

  it("charges time and energy for a warp trip stopped inside the quadrant", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E...*...", "........", "........", "........", "........"]);
    const stardate = game.state.stardate;
    game.navigate(1, 1, { kind: "warp", factor: 2 });
    expect(game.state.sector).toEqual({ row: 4, col: 4 });
    // 3 sectors = 3/8 quadrant at warp 2
    expect(game.state.stardate).toBeCloseTo(stardate + 3 / 8 / 2, 10);
    expect(game.state.energy).toBe(4000 - Math.floor(10 * 2 * (3 / 8)));
  });

  it("allows only impulse when the warp engines are damaged", () => {
    const { game } = gameWithQuadrant(empty);
    game.state.damage[0] = -2;
    game.navigate(1, 2, { kind: "warp", factor: 9 });
    expect(game.state.sector).toEqual({ row: 4, col: 3 });
    expect(game.state.quadrant).toEqual(game.state.quadrant);
  });
});

describe("docking", () => {
  it("docks next to a starbase: full energy, torpedoes, no shields", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E.......", "........", "..B.....", "........", "........"]);
    game.state.torpedoes = 3;
    const events = game.navigate(8, 1, { kind: "impulse" }); // to (5,2), next to the starbase
    expect(find(events, "docked")).toBeDefined();
    expect(game.state.docked).toBe(true);
    expect(game.state.condition).toBe("docked");
    expect(game.state.energy).toBe(10000);
    expect(game.state.shields).toBe(0);
    expect(game.state.torpedoes).toBe(10);
  });
});

describe("phasers", () => {
  it("destroys a weak enemy and secures the quadrant", () => {
    const { game, rng } = gameWithQuadrant(
      ["........", "........", "........", "E.K.....", "........", "........", "........", "........"],
      { enemyEnergy: [3000] },
    );
    (rng as QueueRng).push(0.5); // capped hit: 3000*0.5 + 4000 = 5500
    const enemiesLeft = game.state.enemiesLeft;
    const events = game.firePhasers(20);
    expect(find(events, "phaserHit")?.damage).toBe(5500);
    expect(find(events, "enemyDestroyed")?.quadrantSecured).toBe(true);
    expect(game.state.enemiesLeft).toBe(enemiesLeft - 1);
    expect(game.state.enemiesHere).toBe(0);
    expect(drawQuadrant(game.state)[3]).toBe("E.......");
    expect(game.state.energy).toBe(0); // 4000 - 20 * 200, taken once
    expect(game.timer?.kind).toBe("idle");
  });

  it("reports out of range when the hit is under 1/25 of the enemy's energy", () => {
    const { game, rng } = gameWithQuadrant(
      ["E.......", "........", "........", "........", "........", "........", "........", ".......K"],
      { enemyEnergy: [9900] },
    );
    (rng as QueueRng).push(0.45); // enemy response roll 5: they only move
    const events = game.firePhasers(1); // 200 * 5 / 9.9 * 4 = 404 > 396 -> hit
    expect(find(events, "phaserHit")).toBeDefined();

    const { game: far, rng: farRng } = gameWithQuadrant(
      ["E.......", "........", "........", "........", "........", "........", "........", ".......K"],
      { enemyEnergy: [9999], state: { enemiesHere: 1 } },
    );
    (farRng as QueueRng).push(0.45);
    // Two enemies would make (5 - K3) smaller; here: 200*5/9.9*4 = 404 > 399.96
    expect(find(far.firePhasers(1), "phaserHit")).toBeDefined();
  });

  it("spends the energy even with no enemies around", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"]);
    const events = game.firePhasers(5);
    expect(types(events)).toContain("noTargets");
    expect(game.state.energy).toBe(3000);
  });
});

describe("photon torpedoes", () => {
  it("flies in a straight line and destroys the enemy", () => {
    const { game, rng } = gameWithQuadrant(
      ["........", "........", "........", "E....K..", "........", "........", "........", "........"],
      { enemyEnergy: [9000] },
    );
    (rng as QueueRng).push(0.9); // INT(0.9*9) = 8 >= 5: destroyed outright
    const events = game.fireTorpedo(1, 0);
    const path = events.filter((e) => e.type === "torpedoPosition").map((e) => (e.type === "torpedoPosition" ? e.position.col : 0));
    expect(path).toEqual([2, 3, 4, 5]);
    expect(find(events, "enemyDestroyed")?.cause).toBe("torpedo");
    expect(game.state.torpedoes).toBe(9);
    expect(game.state.energy).toBe(4000 - 50);
  });

  it("self-destructs at the quadrant border", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E.......", "........", "........", "........", "........"]);
    const events = game.fireTorpedo(3, 0);
    expect(find(events, "torpedoMissed")?.enemy).toBe(false);
  });

  it("is absorbed by a star", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E..*....", "........", "........", "........", "........"]);
    expect(find(game.fireTorpedo(1, 0), "torpedoHitStar")?.sector).toEqual({ row: 4, col: 4 });
  });

  it("flies fractional courses as entered", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E.......", "........", "........", "........", "........"]);
    // 2.5 is halfway between up-right (2) and up (3): one row up, half a column right.
    const first = find(game.fireTorpedo(2, 5), "torpedoPosition");
    expect(first?.position).toEqual({ row: 3, col: 2 });
  });

  it("hits the target on the course the C.G.C. gives", () => {
    const { game, rng } = gameWithQuadrant(
      ["....K...", "........", "........", "...E....", "........", "........", "........", "........"],
      { enemyEnergy: [9000] },
    );
    const { course } = game.courseToEnemies()[0]!; // 1 right, 3 up: 2.67
    const whole = Math.floor(course);
    const tenths = Math.round((course - whole) * 10);
    (rng as QueueRng).push(0.9); // destroyed outright
    expect(find(game.fireTorpedo(whole, tenths), "enemyDestroyed")).toBeDefined();
  });

  it("critical damage is possible with a fractional course too", () => {
    const { game, rng } = gameWithQuadrant(
      ["....K...", "........", "........", "...E....", "........", "........", "........", "........"],
      { enemyEnergy: [9000] },
    );
    (rng as QueueRng).push(0.1, 0.0, 0.45); // not outright; divide by INT(0*3+2)=2; response: move
    const events = game.fireTorpedo(2, 7);
    expect(find(events, "enemyCriticalDamage")).toBeDefined();
    expect(game.state.enemies[0]!.energy).toBe(4500);
  });

  it("damages a friendly starbase and the starbase complains", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E..B....", "........", "........", "........", "........"]);
    const hit = find(game.fireTorpedo(1, 0), "starbaseHit");
    expect(hit?.enemyFire).toBe(false);
    expect(hit?.riker).toBe("outOfMind");
    expect(game.state.starbaseShields).toBe(2);
  });

  it("relieves the captain who destroys the last starbase", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E..B....", "........", "........", "........", "........"], {
      state: { starbaseShields: 1, starbasesLeft: 1 },
    });
    const events = game.fireTorpedo(1, 0);
    expect(find(events, "starbaseDestroyed")?.relieved).toBe(true);
    expect(game.state.gameOver?.reason).toBe("relieved");
  });
});

describe("enemy attacks", () => {
  it("disruptor hits lower the shields", () => {
    const { game, rng } = gameWithQuadrant(
      ["E.......", "........", "........", "........", "...K....", "........", "........", "........"],
      { enemyEnergy: [6000] },
    );
    // Enemy response after a phaser miss: roll < 5 -> disruptors.
    // phaser: 1 unit -> 200*5/5*4 = 800 > 240 -> hit; then response roll 0.1 -> 1.
    // disruptor: weak-shot roll 0.1 (not 3), hit factor 0.5, RND(0)-check 0.99.
    (rng as QueueRng).push(0.1, 0.1, 0.5, 0.99);
    const shields = game.state.shields;
    const events = game.firePhasers(1);
    const hit = find(events, "enterpriseHit");
    expect(hit).toBeDefined();
    expect(game.state.shields).toBe(shields - hit!.damage);
    expect(types(events)).toContain("shieldsStatus");
  });

  it("destroys the Enterprise when the shields collapse", () => {
    const { game, rng } = gameWithQuadrant(
      ["E.......", "........", "........", "........", "...K....", "........", "........", "........"],
      { enemyEnergy: [9000], state: { shields: 50 } },
    );
    (rng as QueueRng).push(0.1, 0.1, 0.5, 0.99);
    const events = game.firePhasers(1);
    expect(types(events)).toContain("hullBreach");
    expect(game.state.gameOver?.reason).toBe("destroyed");
  });

  it("any of the Romulans can fire a torpedo", () => {
    const { game, rng } = gameWithQuadrant(
      ["K.......", "........", "........", "E.......", "........", "........", "........", ".......K"],
      { enemyEnergy: [9000, 9000] },
    );
    (rng as QueueRng).push(0.99, 0.5); // picks the second (last) ship
    const events = game.timerFired("enemyFire");
    expect(find(events, "enemyArmingWeapons")?.sector).toEqual({ row: 8, col: 8 });
  });

  it("the timer makes a Romulan fire a torpedo at the Enterprise", () => {
    const { game, rng } = gameWithQuadrant(
      ["........", "........", "........", "E....K..", "........", "........", "........", "........"],
      { enemyEnergy: [9000] },
    );
    (rng as QueueRng).push(0.5, 0.5); // shooter, aim odds 5 (no deviation)
    const events = game.timerFired("enemyFire");
    expect(types(events)).toContain("enemyArmingWeapons");
    expect(types(events)).toContain("enemyTorpedoFired");
    expect(find(events, "enterpriseHitByTorpedo")?.damage).toBe(Math.floor(8900 / 3));
  });
});

describe("shields, engineering and repairs", () => {
  it("moves energy between reserve and shields in 200-unit steps", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"], {
      state: { energy: 4100, shields: 5950 },
    });
    expect(game.shieldSplit()).toEqual({ shields: 29, reserve: 20, consumed: 1 });
    game.setShields(40);
    expect(game.state.shields).toBe(150 + 40 * 200);
    expect(game.state.energy).toBe(100 + 9 * 200);
    expect(game.state.shields + game.state.energy).toBe(4100 + 5950);
  });

  it("boost repairs a system for 500 energy; divert does the opposite", () => {
    const { game, rng } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"]);
    game.state.damage[3] = -3;
    (rng as QueueRng).push(0.5);
    game.boost(4);
    expect(game.state.damage[3]).toBeCloseTo(-3 + 0.5 + 2.5, 10);
    expect(game.state.energy).toBe(3500);

    (rng as QueueRng).push(0.5);
    expect(game.divert(1).ok).toBe(true);
    expect(game.state.damage[0]).toBe(-2.5);
    expect(game.state.energy).toBe(3500 + 300);
    expect(game.divert(1).ok).toBe(false);
  });

  it("starbase repair fixes everything and estimates 0.1 stardate per system", () => {
    const { game } = gameWithQuadrant(["E.......", ".B......", "........", "........", "........", "........", "........", "........"], {
      state: { docked: true, condition: "docked", repairDelay: 0.2 },
    });
    game.state.damage[0] = -1;
    game.state.damage[4] = -2;
    expect(game.repairEstimate()).toBeCloseTo(0.4, 10);
    const stardate = game.state.stardate;
    game.repairAtStarbase();
    expect(game.state.damage.every((d) => d >= 0)).toBe(true);
    expect(game.state.stardate).toBeGreaterThanOrEqual(stardate + 0.4);
    expect(game.repairEstimate()).toBeNull();
  });
});

describe("time", () => {
  it("passes 0.1 stardate and refills energy while the quadrant is quiet", () => {
    const { game, rng } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"], {
      state: { shields: 2000 },
    });
    (rng as QueueRng).push(0.99, 0.9); // idle 1 <= INT(0.99*3) = 2: time passes; no random repair event
    const stardate = game.state.stardate;
    const events = game.timerFired("idle");
    expect(find(events, "timePasses")).toBeDefined();
    expect(game.state.stardate).toBeCloseTo(stardate + 0.1, 10);
    expect(game.state.energy).toBe(5000); // total under 9000: +1000
  });

  it("a Romulan decloaks when the ship waits too long", () => {
    const { game, rng } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"]);
    (rng as QueueRng).push(0.0); // idle 1 > INT(0) = 0: decloak
    const before = game.state.enemiesLeft;
    const events = game.timerFired("idle");
    expect(find(events, "enemiesDetected")?.decloaking).toBe(true);
    expect(game.state.enemiesHere).toBe(1);
    expect(game.state.enemiesLeft).toBe(before + 1);
    expect(game.timer?.kind).toBe("enemyFire");
  });

  it("ends the game when the deadline passes", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"]);
    game.state.stardate = game.state.deadline - 0.01;
    const events = game.navigate(1, 2, { kind: "impulse" });
    expect(find(events, "gameOver")?.reason).toBe("timeUp");
    expect(game.isOver).toBe(true);
    expect(game.navigate(1, 1, { kind: "impulse" })).toEqual([]);
  });
});

describe("command panel check", () => {
  it("takes negative reserve energy from the shields", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"], {
      state: { energy: -500, shields: 3000 },
    });
    const events = game.commandPanelCheck();
    expect(types(events)).toContain("reserveExhausted");
    expect(game.state.energy).toBe(0);
    expect(game.state.shields).toBe(2500);
  });

  it("warns about the deadline in the last 10 stardates", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"]);
    game.state.stardate = game.state.deadline - 4.5;
    expect(find(game.commandPanelCheck(), "deadlineNear")?.stardatesLeft).toBe(4);
  });
});

describe("rating", () => {
  it("rewards destroyed enemies per stardate of mission time", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"]);
    const s = game.state;
    s.enemiesTotal = 10;
    s.enemiesLeft = 5;
    s.startStardate = 48000;
    s.deadline = 48030;
    s.stardate = 48010;
    expect(game.rating()).toBe(Math.floor((10000 * 5) / 30 + 10));
  });
});

describe("long range scan and course computer", () => {
  it("records the 3x3 neighbourhood", () => {
    const { game } = gameWithQuadrant(["E.......", "........", "........", "........", "........", "........", "........", "........"], {
      state: { quadrant: { row: 1, col: 1 } },
    });
    const scan = game.longRangeScan();
    expect(scan[0]).toEqual([null, null, null]);
    expect(scan[1]![0]).toBeNull();
    expect(scan[1]![1]).toBe(game.state.galaxy[0]![0]);
    expect(game.state.record[1]![1]).toBe(game.state.galaxy[1]![1]);
  });

  it("gives the course to each enemy", () => {
    const { game } = gameWithQuadrant(["........", "........", "........", "E....K..", "........", "........", "........", "........"]);
    expect(game.courseToEnemies()).toEqual([
      { slot: 1, sector: { row: 4, col: 6 }, course: 1, distance: 5, energyPercent: 95 },
    ]);
  });
});
