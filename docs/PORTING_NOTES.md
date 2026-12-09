# Porting notes

How the GW-BASIC game maps to the TypeScript code, what was changed, and which
quirks of the original were kept on purpose.

## Structure

| Original | Port |
| --- | --- |
| `002.BAS` (setup) | `src/game/galaxy.ts` → `createGameState()` |
| `001.BAS` game rules | `src/game/engine.ts` → class `Game` |
| `001.BAS` screens, menus, messages | `src/ui/session.ts` (flow, messages), `src/ui/panels.ts` (panel text), `src/ui/bridge.ts` (viewer, map, lights) |
| `003.BAS` status and orders | `src/ui/session.ts` (`missionStatus`, `orders`, `incomingMessage`) |
| `KEY n` / `ON KEY(n)` / `INKEY$` | `src/runtime/keyboard.ts` |
| `ON TIMER(n)` / `TIMER ON/STOP` | `Game.timer` + `src/runtime/clock.ts` (`Countdown`) |
| `SOUND` / `PLAY` / `BEEP` | `src/runtime/sound.ts`, effects in `src/ui/sfx.ts` |
| Variables (`E`, `S`, `K3`, `G()`...) | `GameState` in `src/game/types.ts` (original names in comments) |

The original mixes rules and screen output on every line, jumping with `GOTO`
between them. The port separates the two: every `Game` action changes the
state and returns a list of `GameEvent`s in the order things happened. The UI
turns the events into the original messages, pictures and sounds. That makes
every rule testable without a screen (`tests/game`).

Where the original jumps straight back to the command menu in the middle of a
rule (`GOTO 1720` / `GOTO 1590`), the engine returns `"interrupted"`
internally and the rest of the action is skipped, as in the original.

All randomness goes through an `Rng` (`src/game/rng.ts`); `next()` is `RND(1)`
and `last()` is `RND(0)`.

### Screen coordinates

The original drew on a 640x200 CGA screen with 80x25 text. The converted pictures are
640x400, so every original pixel `y` becomes `2y` (`Y()` and `cgaFill()` in
`src/ui/bridge.ts`), and text row *n* is still text row *n*. The function key bar sits
in row 26, under the picture.

## Fixes

The goal is a game that works correctly, not a copy of every bug. These are
the places where the port does not do what the original did.

| Where | Original | Port |
| --- | --- | --- |
| 1560 | `IF STD>DL` (typo for `ST`), so the deadline was only checked after some moves | Deadline checked after every action |
| 2950, 10820 | Torpedo courses with tenths of 5 or more flew one course too low (2.7 flew as 1.7), so the C.G.C.'s suggestions missed | Courses fly as entered |
| 3120 | Critical torpedo damage compared the torpedo's exact position, so with a fractional course the enemy was always destroyed outright | Compared by sector |
| 3220-3230 | If the destroyed ship was not found at the torpedo's rounded position, enemy slot 3 was zeroed | The ship at that position is removed |
| 3440 | "Relieved of command" could never happen (`K9 > ST-T0-T9` is always true) | Destroying the last starbase yourself ends the mission |
| 3570-3590 | After a torpedo hit, `GOSUB 4080` jumps into the middle of the disruptor loop and the remaining enemies fire with a stale loop counter | Shields and damage are checked once, then the Romulans move |
| 3610 | `FOR I=1 TO K3` moves only the first K3 slots; a living ship in slot 3 could stay put forever | All living Romulans move |
| 3880 | Starbase repair added the time minus 1, so repairs could move the stardate back | Repairs take the estimate plus up to 0.9 |
| 3420 | Destroying the starbase you were docked at left `D0` (docked) set | Docking ends with the starbase |
| 5240 | C.G.C. divides by zero for an enemy in the ship's own sector | Course 5 (cannot happen in normal play) |
| 5780 | Total energy over 10000 set shields to 9000 and reserve to 1000, whatever the split | The reserve is capped, the shields stay |
| 8640 | Phaser shots were weakened by damaged shield control (`D(7)`) | Weakened by damaged phaser control (`D(4)`) |
| 10630 | The firing Romulan was picked with `INT(RND*(K3-1)+1)`, so with 2-3 ships the last one never fired | Any living ship can fire |
| 2260-2350 | Warp moves that stayed inside the quadrant (stopped by an obstacle) cost no time and no energy | Charged for the distance flown, like any warp trip |
| 2590 | When the galaxy edge sends the ship back to its own quadrant, it was put at the edge sector even if that sector was taken | A random empty sector is used if the edge sector is taken |

## Original design kept

These are part of how the game plays, not bugs.

1. **Disruptor hits are at least 1000** per ship
   (`H = energy / distance * RND + 1000`, at most 5000). The game is hard: a
   simple bot that keeps its shields up and shoots back loses most games.
2. **Romulan torpedoes aim at the starbase** when there is one in the quadrant.
3. **Docking resets "over-repaired" systems** (repair above 0) back to 0.
4. **Enemy torpedoes are a bit inaccurate**: 1 in 5 shots is off by 0.1-0.2 in
   each direction.
