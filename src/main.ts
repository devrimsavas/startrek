import "./style.css";
import { CanvasPresenter, Color, VgaScreen } from "./screen";
import { runScreenTest } from "./demo/screenTest";
import { drawGalleryPage, GALLERY_IMAGES, loadGalleryPage } from "./demo/gallery";
import { DomKeySource, Keyboard, Speaker } from "./runtime";

const canvas = document.querySelector<HTMLCanvasElement>("#screen");
if (!canvas) throw new Error("Missing <canvas id=\"screen\">");

const screen = new VgaScreen();
const presenter = new CanvasPresenter(screen, canvas);
presenter.start();

const keyboard = new Keyboard(new DomKeySource());
const speaker = new Speaker();
keyboard.onAnyKey = () => speaker.unlock();

// The two PLAY strings of the original intro (STARTREK.BAS lines 60-70).
const INTRO_THEME = ["O3 MB ML T100 <C1<G1B-1D1>>C1<G1B-1D1", "T150 O2 C2G4<>B-1MLF4P32D8<B-7D8>C2P16C8E1.>"];

// Page 0 is the screen test; pages 1..n are the converted images.
const pageCount = GALLERY_IMAGES.length + 1;
let page = 0;
let stopAnimation: (() => void) | null = null;
let request = 0;

function hint(row: number): void {
  screen.printAt(row, 3, "← → change page   S sound test", Color.DarkGray, Color.Black);
}

async function showPage(): Promise<void> {
  const current = ++request;
  stopAnimation?.();
  stopAnimation = null;

  if (page === 0) {
    stopAnimation = runScreenTest(screen);
    hint(25);
    return;
  }

  try {
    const loaded = await loadGalleryPage(page - 1);
    if (current !== request) return; // a newer page was requested while loading
    drawGalleryPage(screen, loaded);
    hint(30);
  } catch (error) {
    if (current !== request) return;
    screen.cls();
    screen.printAt(1, 1, String(error), Color.LightRed);
  }
}

async function soundTest(): Promise<void> {
  speaker.stop();
  for (const part of INTRO_THEME) await speaker.playMml(part);
}

async function demoLoop(): Promise<void> {
  void showPage();
  for (;;) {
    const key = await keyboard.waitKey();
    if (key.name === "ArrowRight") page = (page + 1) % pageCount;
    else if (key.name === "ArrowLeft") page = (page - 1 + pageCount) % pageCount;
    else if (key.name.toLowerCase() === "s") {
      void soundTest();
      continue;
    } else continue;
    void showPage();
  }
}

void demoLoop();
