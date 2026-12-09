import "./style.css";
import { CanvasPresenter, VgaScreen } from "./screen";
import { runScreenTest } from "./demo/screenTest";

const canvas = document.querySelector<HTMLCanvasElement>("#screen");
if (!canvas) throw new Error("Missing <canvas id=\"screen\">");

const screen = new VgaScreen();
const presenter = new CanvasPresenter(screen, canvas);
presenter.start();

runScreenTest(screen);
