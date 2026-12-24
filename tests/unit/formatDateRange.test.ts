import { describe, expect, test } from "bun:test";
import {
  formatDateRange,
  formatOverallSpan,
} from "../../src/data/formatDateRange";

describe("formatDateRange", () => {
  test("joins start and end with a hyphen for ranges", () => {
    expect(formatDateRange({ start: "Jan 2020", end: "Present" })).toBe(
      "Jan 2020 - Present",
    );
    expect(formatDateRange({ start: "Lip", end: "Wrz 2016" })).toBe(
      "Lip - Wrz 2016",
    );
  });

  test("returns start alone for single-point dates without an end", () => {
    expect(formatDateRange({ start: "Dec 2019" })).toBe("Dec 2019");
  });
});

describe("formatOverallSpan", () => {
  test("spans from the oldest role start to the newest role end", () => {
    expect(
      formatOverallSpan([
        { dates: [{ start: "Mar 2026", end: "Present" }] },
        { dates: [{ start: "Aug 2023", end: "Mar 2026" }] },
        { dates: [{ start: "Jul 2019", end: "Aug 2023" }] },
      ]),
    ).toBe("Jul 2019 – Present");
  });

  test("uses each role's first-listed range without widening across earlier gap ranges", () => {
    expect(
      formatOverallSpan([
        {
          dates: [
            { start: "Oct 2017", end: "Jun 2019" },
            { start: "Jul", end: "Sep 2016" },
          ],
        },
      ]),
    ).toBe("Oct 2017 – Jun 2019");
  });

  test("falls back to start when the newest range has no end", () => {
    expect(formatOverallSpan([{ dates: [{ start: "Dec 2019" }] }])).toBe(
      "Dec 2019 – Dec 2019",
    );
  });

  test("returns an empty string when no roles are present", () => {
    expect(formatOverallSpan([])).toBe("");
  });
});
