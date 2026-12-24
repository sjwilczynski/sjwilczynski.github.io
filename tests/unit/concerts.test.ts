import { describe, expect, test } from "bun:test";
import {
  compareConcertsNewestFirst,
  concertSchema,
  formatConcertDate,
} from "../../src/data/concerts";

const concert = {
  title: "Concert",
  location: "Wroclaw",
  description: "",
  startDate: "28.02.2024",
  endDate: "29.02.2024",
};

describe("concertSchema", () => {
  test("parses DD.MM.YYYY strings once into calendar Date instances", () => {
    const result = concertSchema.parse(concert);
    expect(result.startDate).toEqual(new Date(2024, 1, 28));
    expect(result.endDate).toEqual(new Date(2024, 1, 29));
  });

  for (const invalid of [
    "",
    "2024",
    "2024-02-28",
    "1.02.2024",
    "28.02.2024 extra",
    "aa.bb.cccc",
    "31.02.2024",
    "29.02.2023",
    "29.02.1900",
    "31.04.2024",
    "00.02.2024",
    "28.13.2024",
  ]) {
    test(`rejects invalid concert date ${JSON.stringify(invalid)} on either endpoint`, () => {
      for (const endpoint of ["startDate", "endDate"]) {
        const result = concertSchema.safeParse({
          ...concert,
          [endpoint]: invalid,
        });
        expect(result.success).toBe(false);
        if (result.success) throw new Error("Invalid concert date accepted");
        expect(result.error.issues).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ path: [endpoint] }),
          ]),
        );
      }
    });
  }

  test("rejects a concert whose end precedes its start", () => {
    const result = concertSchema.safeParse({
      ...concert,
      startDate: "01.03.2024",
    });
    expect(result.success).toBe(false);
    if (result.success) throw new Error("Reversed concert dates accepted");
    expect(result.error.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: ["endDate"] })]),
    );
  });

  test("accepts same-day concerts, leap days, and year-crossing ranges", () => {
    for (const [startDate, endDate] of [
      ["29.02.2024", "29.02.2024"],
      ["29.02.2000", "29.02.2000"],
      ["31.12.2024", "01.01.2025"],
    ]) {
      expect(
        concertSchema.safeParse({ ...concert, startDate, endDate }).success,
      ).toBe(true);
    }
  });
});

describe("compareConcertsNewestFirst", () => {
  test("sorts by startDate descending regardless of entry id", () => {
    const entries = [
      {
        id: "99",
        data: {
          startDate: new Date(2012, 3, 14),
          endDate: new Date(2012, 3, 14),
        },
      },
      {
        id: "1",
        data: {
          startDate: new Date(2026, 0, 27),
          endDate: new Date(2026, 0, 27),
        },
      },
      {
        id: "5",
        data: {
          startDate: new Date(2018, 6, 9),
          endDate: new Date(2018, 6, 9),
        },
      },
    ];
    expect(entries.sort(compareConcertsNewestFirst).map((e) => e.id)).toEqual([
      "1",
      "5",
      "99",
    ]);
  });

  test("breaks same-startDate ties by endDate descending, then id descending", () => {
    const sameStart = new Date(2024, 5, 13);
    const entries = [
      { id: "1", data: { startDate: sameStart, endDate: sameStart } },
      {
        id: "2",
        data: { startDate: sameStart, endDate: new Date(2024, 5, 16) },
      },
      { id: "3", data: { startDate: sameStart, endDate: sameStart } },
    ];
    expect(entries.sort(compareConcertsNewestFirst).map((e) => e.id)).toEqual([
      "2",
      "3",
      "1",
    ]);
  });
});

describe("formatConcertDate", () => {
  test("formats single-day and multi-day concerts in EN (en-GB) and PL (pl-PL)", () => {
    const single = new Date(2026, 0, 27);
    expect(formatConcertDate(single, single, "en")).toBe("27/01/2026");
    expect(formatConcertDate(single, single, "pl")).toBe("27.01.2026");

    const start = new Date(2010, 4, 2);
    const end = new Date(2010, 4, 3);
    expect(formatConcertDate(start, end, "en")).toBe("02/05/2010 - 03/05/2010");
    expect(formatConcertDate(start, end, "pl")).toBe("2.05.2010 - 3.05.2010");
  });
});
