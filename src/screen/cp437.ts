import { CP437_CHARS } from "./font8x16";

/** Code used when a character has no CP437 equivalent. */
export const UNKNOWN_CODE = 0x3f; // "?"

const unicodeToCode = new Map<string, number>();
for (let code = 0; code < 256; code++) {
  unicodeToCode.set(CP437_CHARS.charAt(code), code);
}

/**
 * Convert one Unicode character to its CP437 code.
 * Characters outside CP437 become "?".
 */
export function toCp437(char: string): number {
  return unicodeToCode.get(char) ?? UNKNOWN_CODE;
}

/** Convert a string to an array of CP437 codes. */
export function encodeCp437(text: string): number[] {
  const codes: number[] = [];
  for (const char of text) codes.push(toCp437(char));
  return codes;
}

/**
 * The Unicode character for a CP437 code, like GW-BASIC's CHR$().
 * Example: chr(196) === "─".
 */
export function chr(code: number): string {
  if (!Number.isInteger(code) || code < 0 || code > 255) {
    throw new RangeError(`CP437 code out of range: ${code}`);
  }
  return CP437_CHARS.charAt(code);
}
