import "./style.css";
import { CanvasPresenter, VgaScreen } from "./screen";
import { DomKeySource, Keyboard, Speaker } from "./runtime";
import { Controls, KEY_BAR_ROW } from "./ui/controls";
import { runApp } from "./ui/app";
import { loadSettings, nextZoom, saveSettings, zoomLabel, type Settings } from "./settings";

const canvas = document.querySelector<HTMLCanvasElement>("#screen");
const display = document.querySelector<HTMLElement>("#display");
const frame = document.querySelector<HTMLElement>("#frame");
if (!canvas || !display || !frame) throw new Error("Page is missing #screen, #display or #frame");

const screen = new VgaScreen();
const presenter = new CanvasPresenter(screen, canvas, display);
presenter.start();

const keyboard = new Keyboard(new DomKeySource());
const speaker = new Speaker();
keyboard.onAnyKey = () => speaker.unlock();

// ------------------------------------------------------------ toolbar

let settings: Settings = loadSettings();

function button(id: string): HTMLButtonElement {
  const el = document.getElementById(id);
  if (!(el instanceof HTMLButtonElement)) throw new Error(`Missing button #${id}`);
  return el;
}

const soundButton = button("btn-sound");
const zoomButton = button("btn-zoom");
const crtButton = button("btn-crt");

function applySettings(): void {
  speaker.setMuted(!settings.sound);
  presenter.setZoom(settings.zoom);
  frame?.classList.toggle("crt", settings.crt);
  soundButton.textContent = `SOUND: ${settings.sound ? "ON" : "OFF"}`;
  soundButton.classList.toggle("off", !settings.sound);
  zoomButton.textContent = `ZOOM: ${zoomLabel(settings.zoom)}`;
  crtButton.textContent = `CRT: ${settings.crt ? "ON" : "OFF"}`;
  crtButton.classList.toggle("off", !settings.crt);
}

function change(update: Partial<Settings>, source: HTMLButtonElement): void {
  settings = { ...settings, ...update };
  saveSettings(settings);
  applySettings();
  source.blur(); // give the keys back to the game
  canvas?.focus();
}

soundButton.addEventListener("click", () => {
  speaker.unlock();
  change({ sound: !settings.sound }, soundButton);
});
zoomButton.addEventListener("click", () => change({ zoom: nextZoom(settings.zoom) }, zoomButton));
crtButton.addEventListener("click", () => change({ crt: !settings.crt }, crtButton));
applySettings();

// Clicking the function key bar works like pressing the key (handy on laptops without F-keys).
canvas.addEventListener("click", (event) => {
  speaker.unlock();
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * VgaScreen.WIDTH;
  const y = ((event.clientY - rect.top) / rect.height) * VgaScreen.HEIGHT;
  const row = Math.floor(y / 16) + 1;
  const col = Math.floor(x / 8) + 1;
  if (row === KEY_BAR_ROW) {
    const fn = Controls.keyAtColumn(col);
    keyboard.push({ name: `F${fn}`, fn });
  }
});

// ---------------------------------------------------------------- run

if (new URLSearchParams(location.search).has("demo")) {
  void import("./demo/demoMain").then((m) => m.runDemo(screen, keyboard, speaker));
} else {
  void runApp(screen, keyboard, speaker);
}
