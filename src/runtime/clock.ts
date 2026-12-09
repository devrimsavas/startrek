import { abortError, type Key, type Keyboard } from "./keyboard";

/** Wait a number of milliseconds. Rejects with an AbortError when the signal aborts. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Wait for a key, but at most `ms` milliseconds. Resolves with the key, or
 * null on timeout. This is the original's
 * `WHILE INKEY$="" AND TIMER<=TM+15:WEND` pause.
 */
export async function waitKeyOrTimeout(keyboard: Keyboard, ms: number, signal?: AbortSignal): Promise<Key | null> {
  const controller = new AbortController();
  const onAbort = (): void => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    return await Promise.race([
      keyboard.waitKey(controller.signal),
      sleep(ms, controller.signal).then(() => null),
    ]);
  } finally {
    signal?.removeEventListener("abort", onAbort);
    controller.abort();
    if (signal?.aborted) throw abortError();
  }
}

/**
 * A countdown that only runs while armed, like GW-BASIC's ON TIMER(n) with
 * TIMER ON / TIMER STOP. The game arms it while it waits at a menu, so the
 * Romulans can attack while the player thinks, but not in the middle of an
 * action.
 */
export class Countdown {
  private remainingMs = 0;
  private armedAt: number | null = null;

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** Start over with a new duration (stays disarmed until arm()). */
  reset(seconds: number): void {
    this.remainingMs = seconds * 1000;
    if (this.armedAt !== null) this.armedAt = this.now();
  }

  arm(): void {
    if (this.armedAt === null) this.armedAt = this.now();
  }

  disarm(): void {
    if (this.armedAt === null) return;
    this.remainingMs -= this.now() - this.armedAt;
    this.armedAt = null;
  }

  get armed(): boolean {
    return this.armedAt !== null;
  }

  /** Milliseconds until it fires, counting the time it has been armed. */
  get remaining(): number {
    const running = this.armedAt === null ? 0 : this.now() - this.armedAt;
    return Math.max(0, this.remainingMs - running);
  }
}
