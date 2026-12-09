import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Countdown, sleep, waitKeyOrTimeout } from "../../src/runtime/clock";
import { isAbortError, Keyboard, toKey, type Key, type KeySource } from "../../src/runtime/keyboard";
import { defaultMmlState, noteFrequency, parseMml, soundTone, totalDuration } from "../../src/runtime/sound";

class FakeSource implements KeySource {
  listener: ((key: Key) => void) | null = null;
  listen(listener: (key: Key) => void): () => void {
    this.listener = listener;
    return () => (this.listener = null);
  }
  type(name: string): void {
    const key = toKey(name);
    if (key) this.listener?.(key);
  }
}

describe("toKey", () => {
  it("recognises function keys, arrows and characters", () => {
    expect(toKey("F1")).toEqual({ name: "F1", fn: 1 });
    expect(toKey("F10")).toEqual({ name: "F10", fn: 10 });
    expect(toKey("F11")).toBeNull();
    expect(toKey("ArrowUp")).toEqual({ name: "ArrowUp", fn: null });
    expect(toKey("y")).toEqual({ name: "y", fn: null });
    expect(toKey(" ")).toEqual({ name: " ", fn: null });
    expect(toKey("Shift")).toBeNull();
  });
});

describe("Keyboard", () => {
  it("buffers keys for inkey() like INKEY$", () => {
    const source = new FakeSource();
    const kb = new Keyboard(source);
    expect(kb.inkey()).toBeNull();
    source.type("a");
    source.type("F2");
    expect(kb.inkey()?.name).toBe("a");
    expect(kb.inkey()?.fn).toBe(2);
    expect(kb.inkey()).toBeNull();
  });

  it("waitKey() resolves with the next key", async () => {
    const source = new FakeSource();
    const kb = new Keyboard(source);
    const pending = kb.waitKey();
    source.type("Enter");
    await expect(pending).resolves.toEqual({ name: "Enter", fn: null });
  });

  it("waitKey() can be aborted", async () => {
    const kb = new Keyboard(new FakeSource());
    const controller = new AbortController();
    const pending = kb.waitKey(controller.signal);
    controller.abort();
    await expect(pending).rejects.toSatisfy(isAbortError);
  });

  it("clear() empties the buffer and push() works for on-screen buttons", () => {
    const source = new FakeSource();
    const kb = new Keyboard(source);
    source.type("x");
    kb.clear();
    expect(kb.inkey()).toBeNull();
    kb.push({ name: "F5", fn: 5 });
    expect(kb.inkey()?.fn).toBe(5);
  });

  it("drops keys when the buffer is full", () => {
    const source = new FakeSource();
    const kb = new Keyboard(source, 2);
    source.type("a");
    source.type("b");
    source.type("c");
    expect([kb.inkey()?.name, kb.inkey()?.name, kb.inkey()]).toEqual(["a", "b", null]);
  });
});

describe("clock", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("waitKeyOrTimeout returns null after the timeout", async () => {
    const kb = new Keyboard(new FakeSource());
    const pending = waitKeyOrTimeout(kb, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    await expect(pending).resolves.toBeNull();
  });

  it("waitKeyOrTimeout returns the key when one comes first", async () => {
    const source = new FakeSource();
    const kb = new Keyboard(source);
    const pending = waitKeyOrTimeout(kb, 1000);
    source.type("q");
    await expect(pending).resolves.toEqual({ name: "q", fn: null });
    // The key was consumed, not left in the buffer.
    expect(kb.inkey()).toBeNull();
  });

  it("sleep can be aborted", async () => {
    const controller = new AbortController();
    const pending = sleep(5000, controller.signal);
    controller.abort();
    await expect(pending).rejects.toSatisfy(isAbortError);
  });

  it("Countdown only runs while armed", () => {
    let now = 0;
    const c = new Countdown(() => now);
    c.reset(10);
    now = 5000;
    expect(c.remaining).toBe(10000); // not armed yet
    c.arm();
    now = 8000;
    expect(c.remaining).toBe(7000);
    c.disarm();
    now = 20000;
    expect(c.remaining).toBe(7000);
    c.arm();
    now = 27000;
    expect(c.remaining).toBe(0);
  });
});

describe("sound", () => {
  it("treats SOUND 32767 as silence and converts ticks to seconds", () => {
    expect(soundTone(1000, 18.2)).toEqual({ freq: 1000, duration: 1, gap: 0 });
    expect(soundTone(32767, 5).freq).toBeNull();
  });

  it("puts middle C at the start of octave 3", () => {
    expect(noteFrequency(3, 0)).toBeCloseTo(261.63, 1);
    expect(noteFrequency(4, 9)).toBeCloseTo(880, 0);
  });

  it("parses notes, lengths, dots, tempo and octave changes", () => {
    const state = defaultMmlState();
    const tones = parseMml("T120 O3 L4 C D8 E. P4 > C", state);
    expect(tones).toHaveLength(5);
    expect(tones[0]!.freq).toBeCloseTo(261.63, 1);
    expect(tones[0]!.duration + tones[0]!.gap).toBeCloseTo(0.5, 10); // quarter at 120 bpm
    expect(tones[1]!.duration + tones[1]!.gap).toBeCloseTo(0.25, 10); // eighth
    expect(tones[2]!.duration + tones[2]!.gap).toBeCloseTo(0.75, 10); // dotted quarter
    expect(tones[3]).toEqual({ freq: null, duration: 0.5, gap: 0 }); // pause
    expect(tones[4]!.freq).toBeCloseTo(523.25, 1); // C one octave up
    expect(state.octave).toBe(4);
  });

  it("handles sharps, flats and articulation like the original's strings", () => {
    const state = defaultMmlState();
    const tones = parseMml("O3 MB ML T100 <C1<G1B-1D1", state);
    expect(state.background).toBe(true);
    expect(state.articulation).toBe("legato");
    expect(tones[0]!.gap).toBe(0); // legato: no gap
    expect(tones[2]!.freq).toBeCloseTo(noteFrequency(1, 10), 5); // B-flat in octave 1
    expect(totalDuration(tones)).toBeCloseTo(4 * (240 / 100), 10);
  });

  it("keeps PLAY state between calls", () => {
    const state = defaultMmlState();
    parseMml("O1 T200", state);
    const tones = parseMml("C", state);
    expect(tones[0]!.freq).toBeCloseTo(noteFrequency(1, 0), 5);
    expect(state.tempo).toBe(200);
  });
});

import { belongsToControl } from "../../src/runtime/keyboard";

describe("keys on page controls", () => {
  it("leaves Enter and Space on buttons to the button, other keys to the game", () => {
    const button = { tagName: "BUTTON" } as unknown as EventTarget;
    expect(belongsToControl(button, "Enter")).toBe(true);
    expect(belongsToControl(button, " ")).toBe(true);
    expect(belongsToControl(button, "F1")).toBe(false);
    expect(belongsToControl({ tagName: "INPUT" } as unknown as EventTarget, "a")).toBe(true);
    expect(belongsToControl({ tagName: "CANVAS" } as unknown as EventTarget, "Enter")).toBe(false);
    expect(belongsToControl(null, "Enter")).toBe(false);
  });
});
