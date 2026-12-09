import type { Speaker, Tone } from "../runtime";
import { soundTone } from "../runtime";

/** Build a tone list from SOUND freq,ticks pairs. */
function sounds(...pairs: [number, number][]): Tone[] {
  return pairs.map(([f, t]) => soundTone(f, t));
}

function repeat(times: number, make: (i: number) => Tone[]): Tone[] {
  const out: Tone[] = [];
  for (let i = 0; i < times; i++) out.push(...make(i));
  return out;
}

function noise(count: number, low: number, range: number, ticks: number): Tone[] {
  return repeat(count, () => [soundTone(Math.floor(Math.random() * range + low), ticks)]);
}

/**
 * The sound effects of the original, rebuilt from its SOUND and PLAY lines.
 * Every method returns a promise that resolves when the sound has finished.
 */
export class Sfx {
  constructor(private readonly speaker: Speaker) {}

  /** SOUND 1000,1: key click / map refresh. */
  click(): Promise<void> {
    return this.speaker.play(sounds([1000, 1]));
  }

  beep(): Promise<void> {
    return this.speaker.beep();
  }

  /** Line 220: before a pause. */
  pauseStart(): Promise<void> {
    return this.speaker.play(sounds([100, 2]));
  }

  /** Line 240: after a pause, a random high chirp. */
  pauseEnd(): Promise<void> {
    return this.speaker.play(sounds([Math.floor(Math.random() * 2000 + 5000), 1]));
  }

  /** Lines 2780 / 8660: phasers. */
  phaser(): Promise<void> {
    return this.speaker.play([...repeat(30, () => sounds([2000, 0.5], [1950, 1])), soundTone(1950, 5)]);
  }

  /** Line 4010: Romulan disruptors charging. */
  disruptor(): Promise<void> {
    return this.speaker.play(repeat(30, () => sounds([1500, 0.5], [1510, 1])));
  }

  /** Lines 3560 / 4030 / 10750: a hit, or a torpedo launch. */
  impact(): Promise<void> {
    return this.speaker.play(sounds([400, 2], [300, 1], [200, 1], [100, 1], [75, 1], [50, 1], [57, 10]));
  }

  /** PLAY "O1D7": a weak disruptor hit. */
  weakHit(): Promise<void> {
    return this.speaker.playMml("O1D7");
  }

  /** Lines 2900 / 3190: an enemy ship breaks up. */
  smallExplosion(): Promise<void> {
    return this.speaker.play([...noise(150, 37, 1000, 0.1), soundTone(800, 10)]);
  }

  /** Lines 11400-11410: the big explosion. */
  bigExplosion(): Promise<void> {
    return this.speaker.play([...noise(450, 37, 500, 0.1), soundTone(Math.floor(Math.random() * 500 + 37), 30), ...sounds([800, 1], [32767, 1], [800, 20])]);
  }

  /** Line 1330: red alert siren, three sweeps. */
  redAlert(): Promise<void> {
    return this.speaker.play(
      repeat(3, () => [soundTone(137, 5), ...repeat(126, (i) => [soundTone(137 + i * 6, 0.2)]), soundTone(32767, 5)]),
    );
  }

  /** SOUND 800,1:SOUND 32767,1:SOUND 800,8: warning chirp. */
  warning(): Promise<void> {
    return this.speaker.play(sounds([800, 1], [32767, 1], [800, 8]));
  }

  /** SOUND 1000,1:SOUND 32767,1:SOUND 1000,8: alarm chirp. */
  alarm(): Promise<void> {
    return this.speaker.play(sounds([1000, 1], [32767, 1], [1000, 8]));
  }

  /** SOUND 100,1:SOUND 32767,1:SOUND 100,8: starbase hit. */
  starbaseHit(): Promise<void> {
    return this.speaker.play(sounds([100, 1], [32767, 1], [100, 8]));
  }

  /** SOUND 37,9: a damaged system. */
  dud(): Promise<void> {
    return this.speaker.play(sounds([37, 9]));
  }

  /** SOUND 100,5:SOUND 37,9: low energy. */
  lowEnergy(): Promise<void> {
    return this.speaker.play(sounds([100, 5], [37, 9]));
  }

  /** SOUND 100,2:SOUND 150,9: shields low. */
  shieldsLow(): Promise<void> {
    return this.speaker.play(sounds([100, 2], [150, 9]));
  }

  /** SOUND 400,1:SOUND 32767,5:SOUND 400,15: insufficient energy. */
  insufficientEnergy(): Promise<void> {
    return this.speaker.play(sounds([400, 1], [32767, 5], [400, 15]));
  }

  /** PLAY "O3D": time passes. */
  timePasses(): Promise<void> {
    return this.speaker.playMml("O3D");
  }

  /** PLAY "O0MSD10D4": sensors inoperative. */
  sensorsDown(): Promise<void> {
    return this.speaker.playMml("O0MSD10D4");
  }

  /** Lines 10950-10970: warp engines spooling up for `seconds`, then down. */
  async warp(velocity: number, distance: number, seconds: number): Promise<void> {
    const top = 101 + Math.floor((1 / velocity) * distance * 100);
    const up: Tone[] = [];
    for (let f = 100; f <= top; f++) up.push(soundTone(f, 0.5));
    up.push({ freq: top, duration: Math.max(0.2, seconds), gap: 0 });
    for (let f = top; f >= 37; f--) up.push(soundTone(f, 0.25));
    return this.speaker.play(up);
  }

  /** Line 1220: impulse engines. */
  impulse(distance: number): Promise<void> {
    return this.speaker.play(sounds([100, 500 * distance + 100]));
  }

  /** Lines 400 and 520: hull breach alarms and the end. */
  breachAlarm(): Promise<void> {
    return this.speaker.play(sounds([1000, 1], [32767, 1], [1000, 9], [32767, 10]));
  }

  breachEnd(): Promise<void> {
    return this.speaker.play([soundTone(1000, 50), ...noise(300, 37, 1000, 0.1)]);
  }

  stop(): void {
    this.speaker.stop();
  }
}
