import { isAbortError, sleep, waitKeyOrTimeout, type Countdown, type Key, type Keyboard } from "../runtime";
import { chr, Color, VgaScreen } from "../screen";

/** Text row of the function key bar (GW-BASIC's KEY ON line). */
export const KEY_BAR_ROW = 26;

/** A disabled key shows ▒▒▒▒▒▒ like in the original. */
export const DISABLED = chr(177).repeat(6);

export type MenuResult = { kind: "key"; fn: number } | { kind: "timer" };

/**
 * Function key bar, menu waits and pauses. Wraps the keyboard so the game
 * flow can be written like the original: show keys, wait, act.
 */
export class Controls {
  private labels: string[] = Array<string>(10).fill(DISABLED);
  private enabled = new Set<number>();

  /** Called about 30 times a second while waiting at a menu (running lights). */
  idleAnimation: (() => void) | null = null;

  constructor(
    private readonly screen: VgaScreen,
    readonly keyboard: Keyboard,
  ) {}

  /**
   * Set the function key labels (KEY n,"label"). `null` disables a key.
   * Labels are cut or padded to 6 characters.
   */
  setKeys(labels: Partial<Record<number, string | null>>): void {
    this.labels = Array<string>(10).fill(DISABLED);
    this.enabled.clear();
    for (const [fn, label] of Object.entries(labels)) {
      const n = Number(fn);
      if (n < 1 || n > 10 || label === undefined) continue;
      if (label === null) continue;
      this.labels[n - 1] = label;
      this.enabled.add(n);
    }
    this.drawKeyBar();
  }

  /** KEY OFF: hide all labels and disable every key. */
  keysOff(): void {
    this.setKeys({});
  }

  isEnabled(fn: number): boolean {
    return this.enabled.has(fn);
  }

  drawKeyBar(): void {
    this.screen.fillBox(0, (KEY_BAR_ROW - 1) * 16, VgaScreen.WIDTH - 1, KEY_BAR_ROW * 16 - 1, Color.Black);
    this.labels.forEach((label, i) => {
      const col = i * 8 + 1;
      const num = String(i + 1);
      const on = this.enabled.has(i + 1);
      this.screen.printAt(KEY_BAR_ROW, col, num, on ? Color.White : Color.DarkGray, Color.Black);
      const text = label.slice(0, 6).padEnd(7 - num.length, " ");
      this.screen.printAt(KEY_BAR_ROW, col + num.length, text, on ? Color.Black : Color.DarkGray, on ? Color.Cyan : Color.Black);
    });
  }

  /** Function key under a text column of the key bar (for mouse clicks). */
  static keyAtColumn(col: number): number {
    return Math.min(10, Math.max(1, Math.floor((col - 1) / 8) + 1));
  }

  /**
   * Wait for one of the enabled function keys, or for the game timer to run
   * out. The timer only counts down while this waits (TIMER ON at the menu).
   */
  async waitMenu(timer: Countdown | null): Promise<MenuResult> {
    this.keyboard.clear();
    const controller = new AbortController();
    const animation = this.startAnimation();
    timer?.arm();
    try {
      for (;;) {
        const remaining = timer ? timer.remaining : Infinity;
        if (remaining <= 0) return { kind: "timer" };
        const key = await (Number.isFinite(remaining)
          ? waitKeyOrTimeout(this.keyboard, remaining, controller.signal)
          : this.keyboard.waitKey(controller.signal));
        if (key === null) return { kind: "timer" };
        if (key.fn !== null && this.enabled.has(key.fn)) return { kind: "key", fn: key.fn };
      }
    } finally {
      timer?.disarm();
      controller.abort();
      clearInterval(animation);
    }
  }

  private startAnimation(): ReturnType<typeof setInterval> {
    return setInterval(() => this.idleAnimation?.(), 30);
  }

  /** Wait for any key (no timeout). */
  waitKey(): Promise<Key> {
    return this.keyboard.waitKey();
  }

  /**
   * Line 210 / 320: wait for a key or `seconds`, whichever comes first.
   * Any key ends the pause; the key itself is thrown away.
   */
  async pause(seconds: number): Promise<void> {
    try {
      await waitKeyOrTimeout(this.keyboard, seconds * 1000);
    } catch (error) {
      if (!isAbortError(error)) throw error;
    }
  }

  /** Wait without reading keys (animations). */
  delay(ms: number): Promise<void> {
    return sleep(ms);
  }
}
