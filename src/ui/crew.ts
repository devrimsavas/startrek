import { Color, type ColorIndex } from "../screen";

/** Speaker prefixes exactly as the original prints them (R$, D$, W$, WC$, L$). */
export const RIKER = "CMDR.RIKER: ";
export const DATA = "LT.CMDR.DATA: ";
export const WORF = "LT.WORF: ";
export const CRUSHER = "ENS.CRUSHER: ";
export const LAFORGE = "LT.CMDR.LaFORGE: ";
export const TROI = "COUNSELOR TROI: ";
export const DR_CRUSHER = "DR.CRUSHER: ";
export const COMPUTER = "COMPUTER: ";
export const ENGINEERING = "ENGINEERING: ";

const SPEAKER_COLORS: [string, ColorIndex][] = [
  [RIKER, Color.Yellow],
  [DATA, Color.LightGreen],
  [WORF, Color.LightRed],
  [CRUSHER, Color.LightCyan],
  [LAFORGE, Color.LightMagenta],
  [TROI, Color.LightBlue],
  [DR_CRUSHER, Color.LightCyan],
  [COMPUTER, Color.White],
  [ENGINEERING, Color.White],
];

/** Split a message line into the speaker prefix (if any) and the rest, with the speaker's color. */
export function splitSpeaker(line: string): { speaker: string; color: ColorIndex; rest: string } | null {
  for (const [prefix, color] of SPEAKER_COLORS) {
    if (line.startsWith(prefix)) return { speaker: prefix, color, rest: line.slice(prefix.length) };
  }
  return null;
}
