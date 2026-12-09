/**
 * Random numbers, shaped after GW-BASIC's RND:
 * - next() is RND(1): a new number in [0, 1)
 * - last() is RND(0): the previous number again
 *
 * The engine only uses this interface, so tests can pass a seeded or scripted source.
 */
export interface Rng {
  next(): number;
  last(): number;
}

/** Seeded generator (mulberry32). Same seed, same game. */
export class SeededRng implements Rng {
  private state: number;
  private previous = 0;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    this.previous = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    return this.previous;
  }

  last(): number {
    return this.previous;
  }
}

/** Returns the given numbers in order, then repeats the last one. For tests. */
export class ScriptedRng implements Rng {
  private index = 0;
  private previous = 0;

  constructor(private readonly values: readonly number[]) {
    if (values.length === 0) throw new Error("ScriptedRng needs at least one value");
  }

  next(): number {
    const value = this.values[Math.min(this.index, this.values.length - 1)] ?? 0;
    this.index++;
    this.previous = value;
    return value;
  }

  last(): number {
    return this.previous;
  }

  /** How many numbers have been drawn so far. */
  get drawn(): number {
    return this.index;
  }
}

/** GW-BASIC's INT(): rounds toward negative infinity. */
export const int = Math.floor;

/** FNR from the original: a random sector or quadrant coordinate, 1-8. */
export function randomCoord(rng: Rng): number {
  return int(rng.next() * 7.98 + 1.01);
}
