import { expect, it } from "vitest";
import { isDark } from "../../src/ui/icon-tone";

const pixels = (count: number, ...pixel: number[]) => Array.from({ length: count }, () => pixel).flat();

it("finds icons that disappear on a dark page", () => {
  const black = pixels(20, 18, 18, 18, 255);
  expect(isDark(black)).toBe(true);
  expect(isDark([...black, ...pixels(100, 255, 255, 255, 0)])).toBe(true);
  expect(isDark([...black, ...pixels(10, 235, 235, 235, 255)])).toBe(false);
  expect(isDark(pixels(20, 0, 0, 200, 255))).toBe(false);
  expect(isDark(pixels(20, 8, 8, 8, 0))).toBe(false);
});
