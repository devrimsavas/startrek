# Porting notes

How the GW-BASIC game maps to the TypeScript code, what was changed, and which
quirks of the original were kept on purpose.

## Structure

| Original | Port |
| --- | --- |
| `002.BAS` (setup) | `src/game/galaxy.ts` → `createGameState()` |
| `001.BAS` game rules | `src/game/engine.ts` → class `Game` |
| `001.BAS` screens, menus, messages | UI layer (next milestone) |
| `KEY n` / `ON KEY(n)` / `INKEY$` | `src/runtime/keyboard.ts` |
| `ON TIMER(n)` / `TIMER ON/STOP` | `Game.timer` + `src/runtime/clock.ts` (`Countdown`) |
| `SOUND` / `PLAY` / `BEEP` | `src/runtime/sound.ts` |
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

## Fixes (the original would misbehave)

| Where | Original | Port |
| --- | --- | --- |
| 1560 | `IF STD>DL` (typo for `ST`), so the deadline was only checked after some moves | Deadline checked after every action |
| 3220-3230 | If the destroyed ship was not found at the torpedo's rounded position, enemy slot 3 was zeroed | The ship at that position is removed |
| 3570-3590 | After a torpedo hit, `GOSUB 4080` jumps into the middle of the disruptor loop and the remaining enemies fire with a stale loop counter | Shields and damage are checked once, then the Romulans move |
| 3610 | `FOR I=1 TO K3` moves only the first K3 slots; a living ship in slot 3 could stay put forever | All living Romulans move |
| 2590 | When the galaxy edge sends the ship back to its own quadrant, it was put at the edge sector even if that sector was taken | A random empty sector is used if the edge sector is taken |
| 3420 | Destroying the starbase you were docked at left `D0` (docked) set | Docking ends with the starbase |
| 5240 | C.G.C. divides by zero for an enemy in the ship's own sector | Course 5 (cannot happen in normal play) |

## Original behaviour kept on purpose

These look like bugs or odd design, but they are part of how the original
plays. They are kept until we decide otherwise.

1. **Torpedo course x.5-x.9 flies one course lower** (lines 2950 and 10820).
   Entering 2.7 fires at 1.7. The C.G.C. shows the correct course, so its
   suggestions above x.5 miss unless the player adds 1. Romulan torpedoes have
   the same rule, which makes them miss more often.
2. **Starbase repair can move the stardate back** (line 3880):
   `ST = ST + (D3 + INT(RND*10)/10) - 1`.
3. **Moving inside a quadrant with warp is free**: no energy and no stardate
   (energy and time are only charged when crossing into another quadrant).
4. **Phasers use shield control damage** (`D(7)`, line 8640) to weaken the shot,
   not phaser control (`D(4)`).
5. **Disruptor hits are at least 1000** per ship
   (`H = energy / distance * RND + 1000`, at most 5000), so the game is hard:
   a simple bot that keeps shields up and shoots back loses most games.
6. **The "relieved of command" ending can never happen**: its condition
   (`K9 > ST-T0-T9`) is always true while enemies remain.
7. **Docking resets "over-repaired" systems** (`D(I) > 0`) back to 0.
8. **Romulans pick the shooter with `INT(RND*(K3-1)+1)`**, so with 2 or 3 ships
   the last ship never fires torpedoes.
9. **Romulan torpedoes aim at the starbase** when there is one in the quadrant.
