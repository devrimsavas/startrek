import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, nextZoom, parseSettings, zoomLabel } from "../src/settings";

describe("settings", () => {
  it("falls back to defaults for missing or broken data", () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings("not json")).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings('{"sound":"yes","zoom":7}')).toEqual(DEFAULT_SETTINGS);
  });

  it("keeps valid stored values", () => {
    expect(parseSettings('{"sound":false,"zoom":2,"crt":false}')).toEqual({ sound: false, zoom: 2, crt: false });
  });

  it("cycles zoom FIT -> 1x -> 2x -> 3x -> FIT", () => {
    expect([nextZoom("fit"), nextZoom(1), nextZoom(2), nextZoom(3)]).toEqual([1, 2, 3, "fit"]);
    expect(zoomLabel("fit")).toBe("FIT");
    expect(zoomLabel(2)).toBe("2x");
  });
});
