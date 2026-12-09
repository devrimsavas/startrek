/**
 * PC speaker sound: GW-BASIC's SOUND and PLAY on top of Web Audio.
 *
 * parseMml() and soundTone() are pure and turn the original commands into
 * tones; Speaker plays tones as a square wave, one after another, like the
 * single-voice PC speaker.
 */

/** One sound: a frequency (null = silence) held for `duration` seconds, then `gap` seconds of silence. */
export interface Tone {
  freq: number | null;
  duration: number;
  gap: number;
}

/** PLAY settings that carry over from one PLAY statement to the next, like in GW-BASIC. */
export interface MmlState {
  octave: number; // O, 0-6
  length: number; // L, 1-64
  tempo: number; // T, quarter notes per minute, 32-255
  articulation: "normal" | "legato" | "staccato"; // MN, ML, MS
  background: boolean; // MB / MF
}

export function defaultMmlState(): MmlState {
  return { octave: 4, length: 4, tempo: 120, articulation: "normal", background: false };
}

/** GW-BASIC timing unit for SOUND durations: clock ticks, 18.2 per second. */
export const TICKS_PER_SECOND = 18.2;

/** Octave 3 starts with middle C. */
const MIDDLE_C = 261.6256;
const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function noteFrequency(octave: number, semitone: number): number {
  return MIDDLE_C * 2 ** (octave - 3 + semitone / 12);
}

/** SOUND freq, ticks. Frequencies of 32767 (and 0 ticks) are silence, as the original uses them. */
export function soundTone(freq: number, ticks: number): Tone {
  const duration = Math.max(0, ticks) / TICKS_PER_SECOND;
  const audible = freq >= 37 && freq < 32767;
  return { freq: audible ? freq : null, duration, gap: 0 };
}

/**
 * Parse a PLAY string into tones. Updates `state` (octave, tempo, ...) the
 * same way GW-BASIC does. Unknown commands are skipped.
 */
export function parseMml(source: string, state: MmlState = defaultMmlState()): Tone[] {
  const text = source.toUpperCase();
  const tones: Tone[] = [];
  let i = 0;

  const readNumber = (): number | null => {
    const start = i;
    while (i < text.length && /[0-9]/.test(text.charAt(i))) i++;
    return i > start ? Number(text.slice(start, i)) : null;
  };
  const readDots = (): number => {
    let dots = 0;
    while (text.charAt(i) === ".") {
      dots++;
      i++;
    }
    return dots;
  };
  const noteSeconds = (length: number, dots: number): number => {
    let seconds = 240 / state.tempo / length;
    let extra = seconds / 2;
    for (let d = 0; d < dots; d++) {
      seconds += extra;
      extra /= 2;
    }
    return seconds;
  };
  const addNote = (freq: number | null, seconds: number): void => {
    const share = state.articulation === "legato" ? 1 : state.articulation === "staccato" ? 3 / 4 : 7 / 8;
    tones.push({ freq, duration: seconds * share, gap: seconds * (1 - share) });
  };

  while (i < text.length) {
    const ch = text.charAt(i++);
    if (ch in SEMITONES) {
      let semitone = SEMITONES[ch] ?? 0;
      const accidental = text.charAt(i);
      if (accidental === "#" || accidental === "+") {
        semitone++;
        i++;
      } else if (accidental === "-") {
        semitone--;
        i++;
      }
      const length = readNumber() ?? state.length;
      const dots = readDots();
      addNote(noteFrequency(state.octave, semitone), noteSeconds(clamp(length, 1, 64), dots));
    } else if (ch === "N") {
      const n = clamp(readNumber() ?? 0, 0, 84);
      const dots = readDots();
      const seconds = noteSeconds(state.length, dots);
      if (n === 0) tones.push({ freq: null, duration: seconds, gap: 0 });
      else addNote(noteFrequency(Math.floor((n - 1) / 12), (n - 1) % 12), seconds);
    } else if (ch === "P" || ch === "R") {
      const length = clamp(readNumber() ?? state.length, 1, 64);
      tones.push({ freq: null, duration: noteSeconds(length, readDots()), gap: 0 });
    } else if (ch === "O") {
      state.octave = clamp(readNumber() ?? state.octave, 0, 6);
    } else if (ch === "L") {
      state.length = clamp(readNumber() ?? state.length, 1, 64);
    } else if (ch === "T") {
      state.tempo = clamp(readNumber() ?? state.tempo, 32, 255);
    } else if (ch === "<") {
      state.octave = Math.max(0, state.octave - 1);
    } else if (ch === ">") {
      state.octave = Math.min(6, state.octave + 1);
    } else if (ch === "M") {
      const mode = text.charAt(i++);
      if (mode === "N") state.articulation = "normal";
      else if (mode === "L") state.articulation = "legato";
      else if (mode === "S") state.articulation = "staccato";
      else if (mode === "B") state.background = true;
      else if (mode === "F") state.background = false;
    }
    // Spaces and anything else are ignored.
  }
  return tones;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Total length of a list of tones, in seconds. */
export function totalDuration(tones: readonly Tone[]): number {
  return tones.reduce((sum, t) => sum + t.duration + t.gap, 0);
}

// ------------------------------------------------------------------ playback

/**
 * Plays tones on a square-wave "PC speaker". Tones queue up one after
 * another. The returned promise resolves when the queued sound has finished,
 * so callers can wait (foreground) or not (background).
 */
export class Speaker {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private cursor = 0;
  private readonly sources = new Set<OscillatorNode>();
  private readonly mml = defaultMmlState();
  muted = false;
  volume = 0.06;

  /** Browsers only allow audio after a user gesture; call this from a key or click handler. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor = globalThis.AudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = this.volume;
      this.gain.connect(this.ctx.destination);
    }
    void this.ctx.resume();
  }

  /** GW-BASIC SOUND. A duration of 0 stops all queued sound, as in the original. */
  sound(freq: number, ticks: number): Promise<void> {
    if (ticks <= 0) {
      this.stop();
      return Promise.resolve();
    }
    return this.play([soundTone(freq, ticks)]);
  }

  /** GW-BASIC PLAY. */
  playMml(source: string): Promise<void> {
    return this.play(parseMml(source, this.mml));
  }

  /** Short beep, like BEEP (800 Hz for 1/4 second). */
  beep(): Promise<void> {
    return this.play([{ freq: 800, duration: 0.25, gap: 0 }]);
  }

  play(tones: readonly Tone[]): Promise<void> {
    const total = totalDuration(tones);
    const ctx = this.ctx;
    if (!ctx || !this.gain || this.muted || ctx.state !== "running") {
      return waitSeconds(total);
    }
    let t = Math.max(this.cursor, ctx.currentTime + 0.01);
    for (const tone of tones) {
      if (tone.freq !== null && tone.duration > 0) {
        const osc = ctx.createOscillator();
        osc.type = "square";
        osc.frequency.value = tone.freq;
        osc.connect(this.gain);
        osc.start(t);
        osc.stop(t + tone.duration);
        this.sources.add(osc);
        osc.onended = () => this.sources.delete(osc);
      }
      t += tone.duration + tone.gap;
    }
    this.cursor = t;
    return waitSeconds(t - ctx.currentTime);
  }

  /** Turn sound on or off. Turning it off also stops what is playing. */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stop();
  }

  /** Stop everything that is playing or queued. */
  stop(): void {
    for (const osc of this.sources) {
      try {
        osc.stop();
      } catch {
        // already stopped
      }
    }
    this.sources.clear();
    this.cursor = 0;
  }
}

function waitSeconds(seconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, seconds * 1000)));
}
