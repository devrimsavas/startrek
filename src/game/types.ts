import type { SystemId } from "./constants";

/** A position in a quadrant or in the galaxy; 1-based like the original (row = Y, col = X). */
export interface Coord {
  row: number;
  col: number;
}

export type Cell = "empty" | "ship" | "enemy" | "starbase" | "star" | "planet";

export interface Enemy {
  row: number;
  col: number;
  /** Remaining energy; 0 or less means the slot is empty or the ship is destroyed. */
  energy: number;
}

/** Ship condition, C$ in the original. */
export type Condition = "none" | "green" | "yellow" | "red" | "docked";

export type GameOverReason =
  | "won" // all enemies destroyed
  | "timeUp" // deadline passed
  | "destroyed" // shields collapsed
  | "stranded" // out of energy
  | "relieved" // destroyed the last starbase
  | "resigned"; // quit from the abort menu

export interface GameOver {
  reason: GameOverReason;
}

export interface GameState {
  // Time
  stardate: number; // ST
  startStardate: number; // T0
  missionLength: number; // T9
  deadline: number; // DL

  // Ship resources
  energy: number; // E (reserve)
  shields: number; // S
  torpedoes: number; // P
  /** Damage per system, index 0 = system 1. Negative means damaged. D() in the original. */
  damage: number[];

  // Galaxy
  /** Contents per quadrant: enemies*100 + starbases*10 + bodies. G() in the original, [row-1][col-1]. */
  galaxy: number[][];
  /** What the ship has scanned so far; 0 = unknown. Z() in the original. */
  record: number[][];
  enemiesLeft: number; // K9
  enemiesTotal: number; // K7
  starbasesLeft: number; // B9

  // Position
  quadrant: Coord; // Q1 (row), Q2 (col)
  sector: Coord; // S1 (row), S2 (col)

  // Current quadrant
  sectors: Cell[][];
  enemies: Enemy[]; // always 3 slots, K(1..3)
  enemiesHere: number; // K3
  starbasesHere: number; // B3
  bodiesHere: number; // S3
  starbase: Coord | null; // B4, B5
  /** Shield strength of the starbase in this quadrant, 2-4 hits. SB.SHE in the original. */
  starbaseShields: number;

  // Status
  condition: Condition; // C$
  docked: boolean; // D0
  /** Extra repair time at the starbase in this quadrant (D4). */
  repairDelay: number;
  /** Repair progress per travel, used for repair reports (D6). */
  repairStep: number;
  /** Times the "time passes" event fired in a row with no enemy around (TIME(1)). */
  idleCount: number;
  /** True until the first quadrant has been entered (X3$="NEW"). */
  newMission: boolean;

  gameOver: GameOver | null;
}

/** What happened during an action, in order. The UI turns these into messages, sounds and animations. */
export type GameEvent =
  | { type: "missionStart"; quadrant: string }
  | { type: "warpEngaged"; impulse: boolean; velocity: number; destination: string }
  | { type: "enteredQuadrant"; quadrant: string }
  | { type: "starbaseInProximity"; number: number }
  | { type: "docked"; number: number }
  | { type: "stillDocked" }
  | { type: "shieldsDroppedForDocking" }
  | { type: "undocked" }
  | { type: "enemiesDetected"; count: number; decloaking: boolean; docked: boolean; starbase: number }
  | { type: "shieldsLow" }
  | { type: "attackingFirst" }
  | { type: "systemRepaired"; system: SystemId }
  | { type: "systemDamaged"; system: SystemId; cause: "random" | "hit" }
  | { type: "systemImproved"; system: SystemId }
  | { type: "navigationBlocked"; obstacle: "starbase" | "star" | "planet" | "vessel"; sector: Coord }
  | { type: "galaxyEdge"; quadrant: string; sector: Coord }
  | { type: "warpEnginesDamaged" }
  | { type: "enemiesMoved" }
  | { type: "phasersFired"; targets: number }
  | { type: "phasersOutOfRange"; sector: Coord }
  | { type: "phaserHit"; sector: Coord; damage: number; remaining: number }
  | { type: "noTargets" }
  | { type: "wouldFireOnStarbase"; number: number }
  | { type: "torpedoLaunched" }
  | { type: "torpedoPosition"; position: Coord; enemy: boolean }
  | { type: "torpedoMissed"; enemy: boolean }
  | { type: "torpedoHitPlanet"; sector: Coord }
  | { type: "torpedoHitStar"; sector: Coord }
  | { type: "enemyCriticalDamage"; sector: Coord }
  | { type: "enemyDestroyed"; sector: Coord; cause: "phaser" | "torpedo" | "ownTorpedo" | "warpCoreBreach"; quadrantSecured: boolean }
  | { type: "explosion"; at: "enemy" | "starbase" }
  | {
      type: "starbaseHit";
      number: number;
      weapon: "torpedo" | "phaser";
      shieldsPercent: number;
      distress: boolean;
      /** True when the Romulans fired, or the starbase was hit while shielding the Enterprise. */
      enemyFire: boolean;
      /** Riker's reaction when there are no enemies around (player fired on a friendly base). */
      riker: "outOfMind" | "whatTheHell" | null;
    }
  | { type: "starbaseDestroyed"; byPlayer: boolean; relieved: boolean; notifyStarfleet: boolean }
  | { type: "enemyArmingWeapons"; sector: Coord }
  | { type: "enemyTorpedoFired" }
  | { type: "enterpriseHitByTorpedo"; damage: number }
  | { type: "disruptorsPowering" }
  | { type: "starbaseShieldsEnterprise" }
  | { type: "enterpriseHit"; damage: number; from: Coord; minimal: boolean }
  | { type: "shieldsStatus"; percent: number }
  | { type: "warpCoreBreach"; sector: Coord }
  | { type: "starbaseShieldsHolding" }
  | { type: "hullBreach" }
  | { type: "timePasses"; stardate: number }
  | { type: "reserveExhausted" }
  /** LaForge: total energy under 1000. `shieldsPercent` is set when most of it is in the shields. */
  | { type: "lowEnergy"; critical: boolean; shieldsPercent: number | null }
  /** Computer: reserve under 10% while shield control is damaged. */
  | { type: "reserveLowShieldControlDamaged" }
  | { type: "insufficientEnergy"; rerouted: boolean }
  | { type: "deadlineNear"; stardatesLeft: number }
  | { type: "starbaseRepaired" }
  | { type: "gameOver"; reason: GameOverReason };
