import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  buildDisplayRows,
  DAYS,
  DAY_NAMES,
  DEFAULT_SCHEDULE,
  type SlotAssignment,
  type Timetable,
} from "./displayRows";

const HHMM = /^\d{2}:\d{2}$/;
const toMin = (s: string): number => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const pad = (n: number): string => String(n).padStart(2, "0");

// Names are prefixed so they never collide with "Unassigned"/"Break"/"Lunch".
const timetableArb: fc.Arbitrary<Timetable> = fc
  .record({
    subjectNames: fc.array(fc.string({ minLength: 1, maxLength: 12 }), { minLength: 1, maxLength: 8 }),
    teacherNames: fc.array(fc.string({ minLength: 1, maxLength: 12 }), { minLength: 1, maxLength: 8 }),
    cells: fc.array(
      fc.record({
        filled: fc.boolean(),
        subjectIdx: fc.nat(100),
        teacherIdx: fc.nat(100),
      }),
      { minLength: 30, maxLength: 30 },
    ),
  })
  .map(({ subjectNames, teacherNames, cells }) => {
    const subjects = subjectNames.map((n, i) => ({
      id: `s${i}`,
      name: `S:${n}`,
      weeklyLoad: 1,
      teacherId: null,
    }));
    const teachers = teacherNames.map((n, i) => ({ id: `t${i}`, name: `T:${n}` }));
    const slots: SlotAssignment[] = [];
    DAYS.forEach((day, d) => {
      for (let p = 1; p <= 6; p++) {
        const c = cells[d * 6 + p - 1]!;
        if (!c.filled) continue;
        slots.push({
          day,
          periodNumber: p,
          subjectId: subjects[c.subjectIdx % subjects.length]!.id,
          teacherId: teachers[c.teacherIdx % teachers.length]!.id,
        });
      }
    });
    return { subjects, teachers, slots };
  });

describe("buildDisplayRows", () => {
  // Feature: class-x-timetable, Property 23: Display rows are ordered and labeled correctly for every slot state
  // **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
  it("orders and labels rows correctly for every slot state", () => {
    fc.assert(
      fc.property(timetableArb, (tt) => {
        const days = buildDisplayRows(tt);
        expect(days.map((d) => d.day)).toEqual([...DAYS]);

        for (const d of days) {
          expect(d.dayName).toBe(DAY_NAMES[d.day]);
          expect(d.rows).toHaveLength(9);
          expect(d.rows.filter((r) => r.kind === "PERIOD")).toHaveLength(6);
          expect(d.rows.filter((r) => r.kind === "BREAK")).toHaveLength(3);

          // Ascending start-time order
          for (let i = 1; i < d.rows.length; i++) {
            expect(toMin(d.rows[i]!.startTime)).toBeGreaterThan(toMin(d.rows[i - 1]!.startTime));
          }
          // Breaks sit between two periods
          d.rows.forEach((r, i) => {
            if (r.kind === "BREAK") {
              expect(i).toBeGreaterThan(0);
              expect(i).toBeLessThan(d.rows.length - 1);
              expect(d.rows[i - 1]!.kind).toBe("PERIOD");
              expect(d.rows[i + 1]!.kind).toBe("PERIOD");
            }
          });

          const midday = d.rows.filter((r) => r.kind === "BREAK" && r.label === "Lunch");
          expect(midday).toHaveLength(1);

          d.rows.forEach((r, i) => {
            expect(r.startTime).toMatch(HHMM);
            expect(r.endTime).toMatch(HHMM);
            const block = [...DEFAULT_SCHEDULE][i]!;
            expect(r.startTime).toBe(`${pad(block.start.hour)}:${pad(block.start.minute)}`);
            expect(r.endTime).toBe(`${pad(block.end.hour)}:${pad(block.end.minute)}`);
            if (r.kind === "BREAK") {
              expect(r.label).toBe(block.label);
              expect(["Break", "Lunch"]).toContain(r.label);
            } else {
              const slot = tt.slots.find((s) => s.day === d.day && s.periodNumber === r.periodNumber);
              if (slot) {
                const subj = tt.subjects.find((s) => s.id === slot.subjectId)!;
                const teacher = tt.teachers.find((t) => t.id === slot.teacherId)!;
                expect(r.assigned).toBe(true);
                expect(r.subjectName).toBe(subj.name);
                expect(r.teacherName).toBe(teacher.name);
              } else {
                expect(r.assigned).toBe(false);
                expect(r.subjectName).toBe("Unassigned");
                expect(r.teacherName).toBeNull();
              }
            }
          });
        }
      }),
      { numRuns: 100 },
    );
  });

  it("shows every slot as Unassigned for an empty timetable", () => {
    const days = buildDisplayRows({ subjects: [], teachers: [], slots: [] });
    for (const d of days) {
      for (const r of d.rows) {
        if (r.kind === "PERIOD") expect(r.subjectName).toBe("Unassigned");
      }
    }
  });
});
