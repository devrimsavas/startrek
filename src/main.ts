import "./style.css";
import { CanvasPresenter, VgaScreen } from "./screen";
import { DomKeySource, Keyboard, Speaker } from "./runtime";
import { Controls, KEY_BAR_ROW } from "./ui/controls";
import { runApp } from "./ui/app";

const canvas = document.querySelector<HTMLCanvasElement>("#screen");
if (!canvas) throw new Error("Missing <canvas id=\"screen\">");

const screen = new VgaScreen();
const presenter = new CanvasPresenter(screen, canvas);
presenter.start();

const keyboard = new Keyboard(new DomKeySource());
const speaker = new Speaker();
keyboard.onAnyKey = () => speaker.unlock();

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

if (new URLSearchParams(location.search).has("demo")) {
  void import("./demo/demoMain").then((m) => m.runDemo(screen, keyboard, speaker));
} else {
  void runApp(screen, keyboard, speaker);
}
