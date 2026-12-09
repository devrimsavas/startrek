import { describe, expect, it } from "vitest";
import { Controls } from "../../src/ui/controls";
import { splitSpeaker, WORF } from "../../src/ui/crew";
import { fixed, tacticalStatus } from "../../src/ui/panels";
import { starbasePicture } from "../../src/ui/session";
import { Game } from "../../src/game/engine";
import { SeededRng } from "../../src/game/rng";

describe("starbase pictures (lines 600-710)", () => {
  it("shows different views from afar and when docked", () => {
    expect(starbasePicture(250, false)).toBe("b");
    expect(starbasePicture(50, false)).toBe("d");
    expect(starbasePicture(100, false)).toBe("c");
    expect(starbasePicture(250, true)).toBe("e");
    expect(starbasePicture(50, true)).toBe("h");
    expect(starbasePicture(33, true)).toBe("f");
    expect(starbasePicture(100, true)).toBe("g");
  });
});

describe("function key bar", () => {
  it("maps a clicked column to its function key (8 columns per key)", () => {
    expect(Controls.keyAtColumn(1)).toBe(1);
    expect(Controls.keyAtColumn(8)).toBe(1);
    expect(Controls.keyAtColumn(9)).toBe(2);
    expect(Controls.keyAtColumn(80)).toBe(10);
  });
});

describe("panel text", () => {
  it("formats numbers like PRINT USING", () => {
    expect(fixed(48023.75, 7, 1)).toBe("48023.8");
    expect(fixed(42, 5, 0)).toBe("   42");
  });

  it("splits the speaker from the message", () => {
    expect(splitSpeaker(`${WORF}Red alert`)).toMatchObject({ speaker: WORF, rest: "Red alert" });
    expect(splitSpeaker("no speaker")).toBeNull();
  });

  it("describes the condition on the tactical panel (lines 7990-8070)", () => {
    const game = new Game(new SeededRng(1));
    const s = game.state;
    s.condition = "red";
    s.shields = 500;
    expect(tacticalStatus(s)).toBe(" DANGER:  SHIELDS LOW!");
    s.shields = 5000;
    expect(tacticalStatus(s)).toBe(" * RED ALERT *");
    s.damage[3] = -1;
    s.damage[4] = -1;
    expect(tacticalStatus(s)).toBe(" WEAPONS INOPERATIVE");
  });
});
