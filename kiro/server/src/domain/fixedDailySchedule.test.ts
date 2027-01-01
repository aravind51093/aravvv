import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { getDailySchedule, formatTime } from "./fixedDailySchedule.js";
import type { DayOfWeek, TimeBlock, TimeOfDay } from "./types.js";

const toMin = (t: TimeOfDay) => t.hour * 60 + t.minute;
const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

describe("fixed daily schedule", () => {
  // Feature: class-x-timetable, Property 1: The fixed daily schedule is well-formed and identical every day
  // **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**
  it("is well-formed and identical every day", () => {
    const reference = getDailySchedule("MON");
    fc.assert(
      fc.property(fc.constantFrom(...DAYS), (day) => {
        const s = getDailySchedule(day);
        // identical for every day
        expect(s).toEqual(reference);

        const periods = s.filter((b) => b.kind === "PERIOD");
        const breaks = s.filter((b) => b.kind === "BREAK");
        expect(periods).toHaveLength(6);
        expect(breaks).toHaveLength(3);
        expect(periods.map((p) => p.periodNumber)).toEqual([1, 2, 3, 4, 5, 6]);

        // contiguous, no gaps/overlaps, positive durations
        for (let i = 0; i < s.length; i++) {
          expect(toMin(s[i]!.end)).toBeGreaterThan(toMin(s[i]!.start));
          if (i > 0) expect(toMin(s[i]!.start)).toBe(toMin(s[i - 1]!.end));
        }

        // each break has a period before and after
        s.forEach((b: TimeBlock, i) => {
          if (b.kind === "BREAK") {
            expect(s.slice(0, i).some((x) => x.kind === "PERIOD")).toBe(true);
            expect(s.slice(i + 1).some((x) => x.kind === "PERIOD")).toBe(true);
          }
        });

        // fixed anchors
        expect(toMin(s[0]!.start)).toBe(9 * 60);
        expect(toMin(periods[5]!.start)).toBe(15 * 60);
        expect(toMin(periods[5]!.end)).toBe(16 * 60);
      }),
      { numRuns: 100 },
    );
  });

  it("has the exact clock times required", () => {
    const s = getDailySchedule();
    const p = (n: number) => s.find((b) => b.kind === "PERIOD" && b.periodNumber === n)!;
    const range = (b: TimeBlock) => `${formatTime(b.start)}-${formatTime(b.end)}`;
    const breaks = s.filter((b) => b.kind === "BREAK");

    expect(formatTime(p(1).start)).toBe("09:00");
    expect(breaks.map((b) => `${b.label} ${range(b)}`)).toEqual([
      "Break 11:00-11:15",
      "Lunch 12:15-12:45",
      "Break 14:45-15:00",
    ]);
    expect(range(p(6))).toBe("15:00-16:00");
  });
});
