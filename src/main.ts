import "./style.css";
import { CanvasPresenter, Color, VgaScreen } from "./screen";
import { runScreenTest } from "./demo/screenTest";
import { drawGalleryPage, GALLERY_IMAGES, loadGalleryPage } from "./demo/gallery";

const canvas = document.querySelector<HTMLCanvasElement>("#screen");
if (!canvas) throw new Error("Missing <canvas id=\"screen\">");

const screen = new VgaScreen();
const presenter = new CanvasPresenter(screen, canvas);
presenter.start();

// Page 0 is the screen test; pages 1..n are the converted images.
const pageCount = GALLERY_IMAGES.length + 1;
let page = 0;
let stopAnimation: (() => void) | null = null;
let request = 0;

async function showPage(): Promise<void> {
  const current = ++request;
  stopAnimation?.();
  stopAnimation = null;

  if (page === 0) {
    stopAnimation = runScreenTest(screen);
    screen.printAt(25, 3, "← →  change page", Color.DarkGray, Color.Black);
    return;
  }

  try {
    const loaded = await loadGalleryPage(page - 1);
    if (current !== request) return; // a newer page was requested while loading
    drawGalleryPage(screen, loaded);
    screen.printAt(30, 3, "← →  change page", Color.DarkGray, Color.Black);
  } catch (error) {
    if (current !== request) return;
    screen.cls();
    screen.printAt(1, 1, String(error), Color.LightRed);
  }
}

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowRight") page = (page + 1) % pageCount;
  else if (event.key === "ArrowLeft") page = (page - 1 + pageCount) % pageCount;
  else return;
  event.preventDefault();
  void showPage();
});

void showPage();
