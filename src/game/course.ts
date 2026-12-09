import { COURSE_VECTORS } from "./constants";
import type { Coord } from "./types";

/**
 * Step vector for a (possibly fractional) course, 0 <= course < 9.
 * Interpolates between the two neighbouring directions like the original:
 * X1 = C(C1,1) + (C(C1+1,1) - C(C1,1)) * (C1 - INT(C1)).
 */
export function courseStep(course: number): { dRow: number; dCol: number } {
  const whole = Math.floor(course);
  const frac = course - whole;
  // C(0) is an unset array element (0,0) in the original; torpedo course 1.5-1.9 becomes 0.5-0.9.
  const a = whole === 0 ? ([0, 0] as const) : COURSE_VECTORS[whole - 1];
  const b = COURSE_VECTORS[whole];
  if (!a || !b) throw new RangeError(`Course out of range: ${course}`);
  return {
    dRow: a[0] + (b[0] - a[0]) * frac,
    dCol: a[1] + (b[1] - a[1]) * frac,
  };
}

/**
 * The course correction applied to torpedo courses in the original
 * (lines 2950 and 10820): when the decimal part is .5 or more, the whole
 * part drops by one. A course of 3.7 is flown as 2.7.
 */
export function torpedoCourse(whole: number, tenths: number): number {
  let course = whole;
  if (tenths >= 5) course -= 1;
  return course + tenths / 10;
}

/** Same correction for a course that is already a decimal number (Romulan torpedoes). */
export function adjustFractionalCourse(course: number): number {
  return course - Math.floor(course) >= 0.5 ? course - 1 : course;
}

/**
 * Course and distance from one sector to another, as the Course Generating
 * Computer (C.G.C.) works them out (lines 5070-5210).
 */
export function computeCourse(from: Coord, to: Coord): { course: number; distance: number } {
  const dx = to.col - from.col; // X in the original
  const dy = from.row - to.row; // A in the original (up is positive)
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);

  let base: number;
  let course: number;
  if (dx < 0) {
    if (dy > 0) {
      base = 3;
      course = ay >= ax ? base + ax / ay : base + (ax - ay + ax) / ax;
    } else {
      base = 5;
      course = ay <= ax ? base + ay / ax : base + (ay - ax + ay) / ay;
    }
  } else if (dy < 0) {
    base = 7;
    course = ay >= ax ? base + ax / ay : base + (ax - ay + ax) / ax;
  } else if (dx === 0 && dy === 0) {
    course = 5; // same sector; the original divides by zero here
  } else {
    base = 1;
    course = ay <= ax ? base + ay / ax : base + (ay - ax + ay) / ay;
  }

  return { course, distance: Math.floor(Math.sqrt(dx * dx + dy * dy)) };
}

/** Distance between two sectors (FND in the original). */
export function distance(a: Coord, b: Coord): number {
  return Math.sqrt((a.row - b.row) ** 2 + (a.col - b.col) ** 2);
}
