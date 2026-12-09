import { loadGfx, preloadGfx } from "../assets/gfx";
import { Game, SeededRng, type GameOverReason } from "../game";
import type { Keyboard, Speaker } from "../runtime";
import { Color, VgaScreen } from "../screen";
import { Bridge, type BridgeSprites, type ViewerPicture } from "./bridge";
import { Controls } from "./controls";
import { Session } from "./session";
import { Sfx } from "./sfx";

const VIEWERS: ViewerPicture[] = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];

async function loadBridgeSprites(): Promise<BridgeSprites> {
  await preloadGfx(["bridge", ...VIEWERS.map((v) => `viewer-${v}` as const)]);
  const viewers = {} as BridgeSprites["viewers"];
  for (const v of VIEWERS) viewers[v] = await loadGfx(`viewer-${v}`);
  return { bridge: await loadGfx("bridge"), viewers };
}

/** The whole program: load, play missions one after another. */
export async function runApp(screen: VgaScreen, keyboard: Keyboard, speaker: Speaker): Promise<never> {
  const controls = new Controls(screen, keyboard);
  const sfx = new Sfx(speaker);

  screen.cls();
  screen.printAt(23, 40, "LOADING PROGRAM INTO MEMORY...", Color.LightGray);
  const sprites = await loadBridgeSprites();
  const bridge = new Bridge(screen, sprites);

  // ?seed=123 in the address replays the same galaxy and dice (for testing and sharing games).
  const seedParam = Number(new URLSearchParams(location.search).get("seed"));
  let fixedSeed = Number.isInteger(seedParam) && seedParam > 0 ? seedParam : null;

  for (;;) {
    const seed = fixedSeed ?? Math.floor(Math.random() * 2 ** 31);
    fixedSeed = null;
    const game = new Game(new SeededRng(seed));
    const session = new Session(screen, controls, bridge, sfx, game);
    const end = await session.run();
    sfx.stop();
    if (end.kind === "newGame") continue;
    await endScreen(screen, controls, game, end.reason, end.rating);
  }
}

/** Lines 4210-4290 and 004.BAS lines 80-160: the end of a mission. */
async function endScreen(screen: VgaScreen, controls: Controls, game: Game, reason: GameOverReason, rating: number): Promise<void> {
  const s = game.state;
  controls.keysOff();
  screen.color(Color.LightGray, Color.Black);
  screen.cls();
  screen.locate(1, 1);
  if (reason === "destroyed") {
    screen.println("THE ENTERPRISE HAS BEEN DESTROYED. THE FEDERATION WILL SUFFER A GREAT LOSS,");
    screen.println("BUT THE WAR CONTINUES...");
    screen.println();
  } else if (reason === "won") {
    screen.color(Color.Yellow);
    screen.println("CONGRATULATIONS, CAPTAIN! THE LAST KNOWN WARBIRD IN YOUR PART OF THE GALAXY");
    screen.println("MENACING THE FEDERATION HAS BEEN DESTROYED.");
    screen.println("THIS WILL BE A GREAT ASSET TO THE WAR EFFORT.");
    screen.println();
    screen.color(Color.LightGray);
  }
  if (reason !== "won") {
    screen.println(`IT IS STARDATE ${s.stardate.toFixed(1)}`);
    screen.println(`THERE WERE ${s.enemiesLeft} OF ${s.enemiesTotal} ROMULAN WARBIRDS LEFT AT`);
    screen.println("THE END OF YOUR MISSION TIME.");
    screen.println();
  }
  screen.color(Color.White);
  screen.println(`YOUR RATING: ${rating}`);
  screen.color(Color.LightGray);
  screen.locate(15, 10);
  screen.print("** PRESS <RETURN> or <SPACE BAR> TO CONTINUE **");
  for (;;) {
    const key = await controls.waitKey();
    if (key.name === "Enter" || key.name === " ") return;
  }
}
