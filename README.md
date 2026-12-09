# star trek

A browser port of [StarTrek_BASIC](https://github.com/jacklh9/StarTrek_BASIC), a GW-BASIC game from 1993–95 by Jack Hamilton, itself based on *Super Star Trek* from David H. Ahl's *Basic Computer Games* (Creative Computing).

The port is written in TypeScript and draws on an HTML canvas that behaves like a 640x480, 16-color VGA screen.

## Status

- [x] Retro VGA screen layer (palette, CP437 font, text and graphics primitives)
- [x] Game engine: rules, state and events (`src/game`), keyboard, timers and PC speaker sound (`src/runtime`)
- [ ] Bridge screens and menus (playable game)
- [x] Graphics converted from the original CGA screens (`npm run build:gfx`)
- [ ] Sound

## Running

Requires Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open the address Vite prints (usually http://localhost:5173). Use the left and right arrow keys to switch between the screen test and the converted images; press S to play the intro theme.

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm test` | Run the unit tests |
| `npm run build` | Type-check and build to `dist/` |
| `npm run build:font` | Regenerate `src/screen/font8x16.ts` from the `pcface` package |
| `npm run build:gfx` | Convert `original/gfx` to 16-color PNGs in `public/gfx` |

## Project layout

```
original/      Unmodified files from the original game (BASIC sources, CGA graphics)
public/gfx/    Converted 16-color images (generated, but committed)
src/
  assets/      Image loader and the generated image list
  screen/      VGA screen layer: VgaScreen (pixels + drawing), CanvasPresenter (canvas output)
  demo/        Screen test and image gallery
  game/        Game rules and state, independent of the screen
  runtime/     Keyboard, timers and sound (GW-BASIC INKEY$, ON TIMER, SOUND, PLAY)
docs/          Porting notes
tests/         Vitest unit tests
tools/         Build scripts (font generator, graphics converter)
```

## Graphics conversion

The original pictures are 640x200 with 1 bit per pixel. The artist made gray shades with
dither patterns (checkerboards, stripes, dot grids). `tools/convert-gfx.mjs`:

1. reads the `BSAVE` screen dumps from `original/gfx`,
2. finds the dither patterns (`tools/gfx/dither.mjs`) and replaces each one with a solid VGA color,
3. colors lines and areas per screen region (`tools/gfx-config.mjs`),
4. doubles every scanline (200 → 400 lines), so original text row *n* is still text row *n*,
5. writes indexed PNGs to `public/gfx`. They can be touched up in any paint program; colors are mapped back to the nearest VGA color when loaded.

To change the colors, edit `tools/gfx-config.mjs` and run `npm run build:gfx`.

## The VGA screen

`VgaScreen` mirrors the GW-BASIC statements the original game uses, so the port can follow the original code closely:

| GW-BASIC | VgaScreen |
| --- | --- |
| `CLS` | `cls()` |
| `COLOR fg, bg` | `color(fg, bg)` |
| `LOCATE row, col` | `locate(row, col)` (1-based, like BASIC) |
| `PRINT "TEXT";` / `PRINT "TEXT"` | `print("TEXT")` / `println("TEXT")` |
| `CHR$(n)` | `chr(n)` |
| `PSET (x,y),c` / `POINT(x,y)` | `pset(x, y, c)` / `point(x, y)` |
| `LINE (x1,y1)-(x2,y2),c[,B[F]]` | `line(...)`, `box(...)`, `fillBox(...)` |
| `CIRCLE (x,y),r,c,,,aspect` | `circle(x, y, r, c, aspect)` |
| `PAINT (x,y),fill,border` | `paint(x, y, fill, border)` |
| `GET (x1,y1)-(x2,y2),A` / `PUT (x,y),A,mode` | `getImage(...)` / `putImage(x, y, sprite, mode)` |
| `PALETTE n, color` | `setPaletteColor(n, rgb)` |

## Porting notes

See [docs/PORTING_NOTES.md](docs/PORTING_NOTES.md) for how the BASIC code maps to the TypeScript code, the bugs that were fixed, and the original quirks that were kept.

## Credits

- Original game and graphics: Jack Hamilton ([jacklh9/StarTrek_BASIC](https://github.com/jacklh9/StarTrek_BASIC))
- *Super Star Trek*: David H. Ahl, *Basic Computer Games*, Creative Computing
- Font: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)

Star Trek and related names are trademarks of their respective owners. This is a non-commercial fan project.
