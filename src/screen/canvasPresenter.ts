import { VgaScreen } from "./vgaScreen";

/**
 * Copies a VgaScreen to a <canvas> once per animation frame (only when the
 * screen changed) and keeps the canvas scaled to fit its container with
 * sharp, square pixels.
 */
export class CanvasPresenter {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly image: ImageData;
  private readonly rgba: Uint32Array;
  private readonly lut = new Uint32Array(16);
  private lastVersion = -1;
  private frameId = 0;
  private readonly resizeObserver: ResizeObserver;

  constructor(
    private readonly screen: VgaScreen,
    private readonly canvas: HTMLCanvasElement,
  ) {
    canvas.width = VgaScreen.WIDTH;
    canvas.height = VgaScreen.HEIGHT;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) throw new Error("2D canvas is not supported in this browser");
    this.ctx = ctx;
    this.image = ctx.createImageData(VgaScreen.WIDTH, VgaScreen.HEIGHT);
    this.rgba = new Uint32Array(this.image.data.buffer);

    const container = canvas.parentElement ?? document.body;
    this.resizeObserver = new ResizeObserver(() => this.fitTo(container));
    this.resizeObserver.observe(container);
    this.fitTo(container);
  }

  /** Start redrawing on every animation frame. */
  start(): void {
    if (this.frameId !== 0) return;
    const loop = (): void => {
      this.render();
      this.frameId = requestAnimationFrame(loop);
    };
    this.frameId = requestAnimationFrame(loop);
  }

  stop(): void {
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
  }

  dispose(): void {
    this.stop();
    this.resizeObserver.disconnect();
  }

  /** Copy the screen to the canvas now, if it changed since the last render. */
  render(): void {
    if (this.screen.version === this.lastVersion) return;
    this.lastVersion = this.screen.version;

    // ImageData is RGBA in memory; on little-endian machines a Uint32 reads it as ABGR.
    const palette = this.screen.getPalette();
    for (let i = 0; i < 16; i++) {
      const rgb = palette[i] ?? 0;
      const r = (rgb >> 16) & 0xff;
      const g = (rgb >> 8) & 0xff;
      const b = rgb & 0xff;
      this.lut[i] = (0xff << 24) | (b << 16) | (g << 8) | r;
    }

    const src = this.screen.pixels;
    for (let i = 0; i < src.length; i++) {
      this.rgba[i] = this.lut[src[i] ?? 0] ?? 0;
    }
    this.ctx.putImageData(this.image, 0, 0);
  }

  /** Use the largest whole-number scale that fits; shrink smoothly only if the window is smaller than 640x480. */
  private fitTo(container: HTMLElement): void {
    const fit = Math.min(container.clientWidth / VgaScreen.WIDTH, container.clientHeight / VgaScreen.HEIGHT);
    const scale = fit >= 1 ? Math.floor(fit) : Math.max(fit, 0.25);
    this.canvas.style.width = `${VgaScreen.WIDTH * scale}px`;
    this.canvas.style.height = `${VgaScreen.HEIGHT * scale}px`;
  }
}
