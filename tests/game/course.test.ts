import { describe, expect, it } from "vitest";
import { computeCourse, courseStep } from "../../src/game/course";

describe("course vectors", () => {
  it("points 1 right, 3 up, 5 left, 7 down", () => {
    expect(courseStep(1)).toEqual({ dRow: 0, dCol: 1 });
    expect(courseStep(3)).toEqual({ dRow: -1, dCol: 0 });
    expect(courseStep(5)).toEqual({ dRow: 0, dCol: -1 });
    expect(courseStep(7)).toEqual({ dRow: 1, dCol: 0 });
  });

  it("interpolates fractional courses", () => {
    expect(courseStep(1.5)).toEqual({ dRow: -0.5, dCol: 1 });
    expect(courseStep(8.5)).toEqual({ dRow: 0.5, dCol: 1 });
  });

  it("rejects courses outside 1 to 9", () => {
    expect(() => courseStep(9)).toThrow(RangeError);
    expect(() => courseStep(0.5)).toThrow(RangeError);
  });
});

describe("course generating computer", () => {
  const from = { row: 4, col: 4 };
  it.each([
    [{ row: 4, col: 7 }, 1],
    [{ row: 1, col: 7 }, 2],
    [{ row: 1, col: 4 }, 3],
    [{ row: 1, col: 1 }, 4],
    [{ row: 4, col: 1 }, 5],
    [{ row: 7, col: 1 }, 6],
    [{ row: 7, col: 4 }, 7],
    [{ row: 7, col: 7 }, 8],
  ])("course to %o is %d", (to, course) => {
    expect(computeCourse(from, to).course).toBeCloseTo(course, 10);
  });

  it("works out in-between courses and the distance", () => {
    const result = computeCourse({ row: 4, col: 1 }, { row: 2, col: 5 }); // 4 right, 2 up
    expect(result.course).toBeCloseTo(1.5, 10);
    expect(result.distance).toBe(4);
  });
});
