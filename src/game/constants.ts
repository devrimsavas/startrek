/** Ship systems, numbered as in the original D() array (1-8). */
export const SYSTEMS = [
  "Warp Engines",
  "Short Range Sensors",
  "Long Range Sensors",
  "Phaser Control",
  "Photon Tubes",
  "Damage Control",
  "Shield Control",
  "Library-Computer",
] as const;

export const System = {
  WarpEngines: 1,
  ShortRangeSensors: 2,
  LongRangeSensors: 3,
  PhaserControl: 4,
  PhotonTubes: 5,
  DamageControl: 6,
  ShieldControl: 7,
  LibraryComputer: 8,
} as const;

export type SystemId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export function systemName(id: SystemId): string {
  return SYSTEMS[id - 1] ?? "?";
}

/** Galaxy and quadrant size. */
export const GRID = 8;

/** Maximum total energy (E0) and torpedoes (P0) from the original. */
export const MAX_ENERGY = 10000;
export const MAX_TORPEDOES = 10;

/** S9 in the original; enemy ships start with S9*45 + 0..999 energy. */
export const ENEMY_ENERGY_BASE = 200;

/** One step of energy in the shield, phaser and engineering panels (FNPOW divides by this). */
export const ENERGY_UNIT = 200;

/** Energy used by engineering "boost" and "divert" (BOOST in the original). */
export const BOOST_ENERGY = 500;

/** Energy used per photon torpedo launch. */
export const TORPEDO_ENERGY = 50;

/**
 * Course vectors C(1..9) as [row delta, column delta]. Course 1 points right,
 * 3 up, 5 left, 7 down; 9 repeats 1 so fractional courses can interpolate.
 */
export const COURSE_VECTORS: readonly (readonly [number, number])[] = [
  [0, 1], // 1
  [-1, 1], // 2
  [-1, 0], // 3
  [-1, -1], // 4
  [0, -1], // 5
  [1, -1], // 6
  [1, 0], // 7
  [1, 1], // 8
  [0, 1], // 9
];

const REGIONS_WEST = ["Antares", "Rigel", "Procyon", "Vega", "Canopus", "Altair", "Sagittarius", "Pollux"];
const REGIONS_EAST = ["Sirius", "Deneb", "Capella", "Betelgeuse", "Aldebaran", "Regulus", "Arcturus", "Spica"];
const NUMERALS = [" I  ", " II ", " III", " IV "];

/** Region name of a quadrant (1-based row and column), e.g. "Antares". */
export function regionName(row: number, col: number): string {
  const names = col <= 4 ? REGIONS_WEST : REGIONS_EAST;
  return names[row - 1] ?? "?";
}

/**
 * Full quadrant name as the original prints it, e.g. "Antares II ".
 * The numeral part is padded to 4 characters like in the original.
 */
export function quadrantName(row: number, col: number): string {
  return regionName(row, col) + (NUMERALS[(col - 1) % 4] ?? "");
}

/** Starbase number shown in messages: INT(100 * (Q2 / Q1)). */
export function starbaseNumber(quadrantRow: number, quadrantCol: number): number {
  return Math.floor(100 * (quadrantCol / quadrantRow));
}
