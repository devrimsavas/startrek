import { GFX, loadGfx, type GfxName } from "../assets/gfx";
import { Color, VgaScreen, type Sprite } from "../screen";

export const GALLERY_IMAGES = Object.keys(GFX) as GfxName[];

export interface GalleryPage {
  name: GfxName;
  index: number;
  base: Sprite;
  overlay: Sprite | null;
}

/**
 * Load one converted image. Main-viewer pictures only cover the top of the
 * screen, so they come with the bridge as a base, the same way the original
 * game BLOADed them over the bridge screen.
 */
export async function loadGalleryPage(index: number): Promise<GalleryPage> {
  const name = GALLERY_IMAGES[index];
  if (!name) throw new RangeError(`No gallery image ${index}`);
  if (name.startsWith("viewer-")) {
    const [base, overlay] = await Promise.all([loadGfx("bridge"), loadGfx(name)]);
    return { name, index, base, overlay };
  }
  return { name, index, base: await loadGfx(name), overlay: null };
}

export function drawGalleryPage(screen: VgaScreen, page: GalleryPage): void {
  screen.color(Color.LightGray, Color.Black);
  screen.cls();
  screen.putImage(0, 0, page.base, "pset");
  if (page.overlay) screen.putImage(0, 0, page.overlay, "pset");

  const { width, height } = GFX[page.name];
  screen.printAt(27, 3, `GALLERY ${page.index + 1}/${GALLERY_IMAGES.length}`, Color.Yellow);
  screen.printAt(27, 20, `${page.name}.png`, Color.White);
  screen.printAt(27, 45, `${width}x${height}`, Color.DarkGray);
  if (page.overlay) screen.printAt(28, 20, "(drawn over bridge.png)", Color.DarkGray);
}
