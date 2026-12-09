/**
 * A key press. `name` is a single character for printable keys, otherwise
 * one of: F1-F10, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Enter,
 * Backspace, Escape, Tab.
 */
export interface Key {
  name: string;
  /** Function key number 1-10, if this is a function key. */
  fn: number | null;
}

const SPECIAL_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "Backspace", "Escape", "Tab"]);

/** Turn a DOM key value into a Key, or null for keys the game ignores (Shift, Control, ...). */
export function toKey(domKey: string): Key | null {
  const fn = /^F(\d{1,2})$/.exec(domKey);
  if (fn) {
    const n = Number(fn[1]);
    return n >= 1 && n <= 10 ? { name: domKey, fn: n } : null;
  }
  if (SPECIAL_KEYS.has(domKey)) return { name: domKey, fn: null };
  if (domKey === " " || domKey.length === 1) return { name: domKey, fn: null };
  return null;
}

/** Something keys can come from. The DOM is one source; tests and on-screen buttons are others. */
export interface KeySource {
  /** Start delivering keys to `listener`. Returns a function that stops it. */
  listen(listener: (key: Key) => void): () => void;
}

/** Keys from the browser window. Function keys and arrows don't reach the browser (no F5 reload, no scrolling). */
export class DomKeySource implements KeySource {
  constructor(private readonly target: Window = window) {}

  listen(listener: (key: Key) => void): () => void {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey) return; // leave browser shortcuts alone
      if (belongsToControl(event.target, event.key)) return; // a key for the toolbar, not the game
      const key = toKey(event.key);
      if (!key) return;
      if (key.fn !== null || key.name.startsWith("Arrow") || key.name === "Tab" || key.name === " " || key.name === "Backspace") {
        event.preventDefault();
      }
      listener(key);
    };
    this.target.addEventListener("keydown", onKeyDown);
    return () => this.target.removeEventListener("keydown", onKeyDown);
  }
}

/**
 * Keyboard buffer like GW-BASIC's: keys queue up until read.
 * inkey() is INKEY$ (never waits), waitKey() waits for the next key.
 */
export class Keyboard {
  private readonly buffer: Key[] = [];
  private readonly waiters: ((key: Key) => void)[] = [];
  private readonly stop: () => void;

  /** Called for every key, before it reaches the buffer. Used to unlock audio on the first key. */
  onAnyKey: ((key: Key) => void) | null = null;

  constructor(
    source: KeySource,
    private readonly capacity = 15,
  ) {
    this.stop = source.listen((key) => this.push(key));
  }

  /** Add a key as if it was typed (for on-screen buttons). */
  push(key: Key): void {
    this.onAnyKey?.(key);
    const waiter = this.waiters.shift();
    if (waiter) {
      waiter(key);
      return;
    }
    if (this.buffer.length < this.capacity) this.buffer.push(key);
  }

  /** The next buffered key, or null (INKEY$). */
  inkey(): Key | null {
    return this.buffer.shift() ?? null;
  }

  /** Wait for the next key. Rejects with an AbortError when the signal aborts. */
  waitKey(signal?: AbortSignal): Promise<Key> {
    const buffered = this.buffer.shift();
    if (buffered) return Promise.resolve(buffered);
    return new Promise<Key>((resolve, reject) => {
      if (signal?.aborted) {
        reject(abortError());
        return;
      }
      const waiter = (key: Key): void => {
        signal?.removeEventListener("abort", onAbort);
        resolve(key);
      };
      const onAbort = (): void => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(abortError());
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiters.push(waiter);
    });
  }

  /** Throw away buffered keys (the original's "CLR BUFFER" loops). */
  clear(): void {
    this.buffer.length = 0;
  }

  dispose(): void {
    this.stop();
    this.waiters.length = 0;
  }
}

/**
 * Keys meant for a page control rather than the game: anything typed into a
 * text field or list, and Enter/Space on a focused button or link (which
 * would click it).
 */
export function belongsToControl(target: EventTarget | null, key: string): boolean {
  const tag = (target as { tagName?: string } | null)?.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return true;
  if (tag === "BUTTON" || tag === "A") return key === "Enter" || key === " ";
  return false;
}

export function abortError(): Error {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}
