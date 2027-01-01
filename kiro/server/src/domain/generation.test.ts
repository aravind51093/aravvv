import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { generateTimetable } from "./generation.js";
import type { DayOfWeek, SlotAssignment, Subject, Teacher, Timetable } from "./types.js";

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];
const RUNS = { numRuns: 100 };

/** Builds a timetable with n subjects, each with its own teacher. */
function build(loads: number[], slots: SlotAssignment[] = []): Timetable {
  const subjects: Subject[] = loads.map((weeklyLoad, i) => ({
    id: `s${i}`,
    name: `Subject ${i}`,
    weeklyLoad,
    teacherId: `t${i}`,
  }));
  const teachers: Teacher[] = loads.map((_, i) => ({ id: `t${i}`, name: `Teacher ${i}` }));
  return { subjects, teachers, slots };
}

/** Loads for `n` subjects summing to exactly 30, each within 1..10 (max 2/day x 5 days). */
const loadsArb = (minN = 3, maxN = 6): fc.Arbitrary<number[]> =>
  fc
    .tuple(fc.integer({ min: minN, max: maxN }), fc.array(fc.nat(), { minLength: 30, maxLength: 30 }))
    .map(([n, picks]) => {
      const loads = new Array<number>(n).fill(1);
      let extra = 30 - n;
      for (const p of picks) {
        if (extra === 0) break;
        for (let k = 0; k < n; k++) {
          const idx = (p + k) % n;
          if ((loads[idx] as number) < 10) {
            loads[idx] = (loads[idx] as number) + 1;
            extra--;
            break;
          }
        }
      }
      return loads;
    });

/** A valid partial timetable: a generated full one with a random subset of slots kept as "manual". */
const partialArb = (minN = 3, maxN = 6): fc.Arbitrary<Timetable> =>
  fc
    .tuple(loadsArb(minN, maxN), fc.array(fc.boolean(), { minLength: 30, maxLength: 30 }))
    .map(([loads, keep]) => {
      const full = generateTimetable(build(loads));
      if (!full.ok) throw new Error(`setup generation failed: ${full.error.message}`);
      const slots = full.value.timetable.slots.filter((_, i) => keep[i]);
      return build(loads, slots);
    });

const cellKey = (s: { day: string; periodNumber: number }) => `${s.day}|${s.periodNumber}`;
const slotKey = (s: SlotAssignment) => `${s.day}|${s.periodNumber}|${s.subjectId}|${s.teacherId}`;

describe("generateTimetable properties", () => {
  it("Property 16: fills every subject to exactly its weekly load", () => {
    // Feature: class-x-timetable, Property 16: Generation fills every subject to exactly its weekly load
    // **Validates: Requirements 4.1**
    fc.assert(
      fc.property(partialArb(), (tt) => {
        const r = generateTimetable(tt);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        for (const subj of tt.subjects) {
          const n = r.value.timetable.slots.filter((s) => s.subjectId === subj.id).length;
          expect(n).toBe(subj.weeklyLoad);
        }
        expect(r.value.timetable.slots.length).toBe(30);
        expect(new Set(r.value.timetable.slots.map(cellKey)).size).toBe(30);
      }),
      RUNS,
    );
  });

  it("Property 17: preserves every manual assignment", () => {
    // Feature: class-x-timetable, Property 17: Generation preserves every manual assignment
    // **Validates: Requirements 4.2**
    fc.assert(
      fc.property(partialArb(), (tt) => {
        const r = generateTimetable(tt);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const result = new Set(r.value.timetable.slots.map(slotKey));
        for (const s of tt.slots) expect(result.has(slotKey(s))).toBe(true);
      }),
      RUNS,
    );
  });

  it("Property 18: never double-books a teacher", () => {
    // Feature: class-x-timetable, Property 18: Generated timetables never double-book a teacher
    // **Validates: Requirements 4.3**
    fc.assert(
      fc.property(partialArb(), (tt) => {
        const r = generateTimetable(tt);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const seen = new Set<string>();
        for (const s of r.value.timetable.slots) {
          const k = `${cellKey(s)}|${s.teacherId}`;
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }),
      RUNS,
    );
  });

  it("Property 19: caps each subject at 2 occurrences per day", () => {
    // Feature: class-x-timetable, Property 19: Generated timetables cap each subject at 2 occurrences per day
    // **Validates: Requirements 4.4**
    fc.assert(
      fc.property(partialArb(), (tt) => {
        const r = generateTimetable(tt);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const counts = new Map<string, number>();
        for (const s of r.value.timetable.slots) {
          const k = `${s.day}|${s.subjectId}`;
          counts.set(k, (counts.get(k) ?? 0) + 1);
        }
        for (const c of counts.values()) expect(c).toBeLessThanOrEqual(2);
      }),
      RUNS,
    );
  });

  it("Property 20: rejects when weekly loads do not sum to 30", () => {
    // Feature: class-x-timetable, Property 20: Generation is rejected when weekly loads do not sum to 30
    // **Validates: Requirements 4.5**
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 30 }), { minLength: 1, maxLength: 8 }).filter(
          (l) => l.reduce((a, b) => a + b, 0) !== 30,
        ),
        (loads) => {
          const tt = build(loads);
          const before = JSON.stringify(tt);
          const r = generateTimetable(tt);
          expect(r.ok).toBe(false);
          if (r.ok) return;
          const sum = loads.reduce((a, b) => a + b, 0);
          expect(r.error.code).toBe("WEEKLY_LOAD_SUM_MISMATCH");
          expect((r.error.details as { difference: number }).difference).toBe(sum - 30);
          expect(JSON.stringify(tt)).toBe(before);
        },
      ),
      RUNS,
    );
  });

  it("Property 21: rejects when manual assignments already violate a constraint", () => {
    // Feature: class-x-timetable, Property 21: Generation is rejected when existing manual assignments already violate a constraint
    // **Validates: Requirements 4.6**
    const kindArb = fc.constantFrom("TEACHER_CONFLICT", "MAX_TWO_PER_DAY", "WEEKLY_LOAD");
    fc.assert(
      fc.property(loadsArb(4, 6), kindArb, fc.integer({ min: 0, max: 4 }), (loads, kind, d) => {
        const day = DAYS[d] as DayOfWeek;
        const slot = (subj: number, dd: DayOfWeek, p: number, teacher = `t${subj}`): SlotAssignment => ({
          day: dd,
          periodNumber: p,
          subjectId: `s${subj}`,
          teacherId: teacher,
        });
        let tt: Timetable;
        if (kind === "TEACHER_CONFLICT") {
          // Two subjects share teacher t0 and are placed in the same cell.
          tt = build(loads, [slot(0, day, 1), slot(1, day, 1, "t0")]);
        } else if (kind === "MAX_TWO_PER_DAY") {
          tt = build(loads, [slot(0, day, 1), slot(0, day, 2), slot(0, day, 3)]);
        } else {
          // Subject with load <= 9 gets load+1 slots, at most 2 per day.
          const idx = loads.findIndex((l) => l <= 9);
          const extra: SlotAssignment[] = [];
          for (let k = 0; k < (loads[idx] as number) + 1; k++) {
            extra.push(slot(idx, DAYS[Math.floor(k / 2)] as DayOfWeek, (k % 2) + 1));
          }
          tt = build(loads, extra);
        }
        const before = JSON.stringify(tt);
        const r = generateTimetable(tt);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        const details = r.error.details as { rule: string; slots: unknown[] };
        expect(details.rule).toBe(kind);
        expect(details.slots.length).toBeGreaterThanOrEqual(2);
        expect(JSON.stringify(tt)).toBe(before);
      }),
      RUNS,
    );
  });

  it("Property 22: filledCount equals the number of slots filled", () => {
    // Feature: class-x-timetable, Property 22: A successful generation reports exactly the number of slots it filled
    // **Validates: Requirements 4.8**
    fc.assert(
      fc.property(partialArb(), (tt) => {
        const r = generateTimetable(tt);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.filledCount).toBe(r.value.timetable.slots.length - tt.slots.length);
        expect(r.value.filledCount).toBe(30 - tt.slots.length);
      }),
      RUNS,
    );
  });
});

describe("generateTimetable timeout (Req 4.7)", () => {
  it("stops on an exhausted time budget, reports one blocking rule, leaves slots unchanged", () => {
    // Unsatisfiable input: subject s0 (load 10) already has MON-FRI period 1 and 2 filled by other
    // subjects' teachers in a way that no schedule exists is hard to craft cheaply, so use an
    // injected budget that is already exhausted.
    const tt = build([10, 10, 10], [{ day: "MON", periodNumber: 1, subjectId: "s0", teacherId: "t0" }]);
    const before = JSON.stringify(tt);
    const r = generateTimetable(tt, { timeBudgetMs: -1 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.code).toBe("GENERATION_TIMEOUT");
    const rule = (r.error.details as { rule: string }).rule;
    expect(["WEEKLY_LOAD", "TEACHER_CONFLICT", "MAX_TWO_PER_DAY"]).toContain(rule);
    expect(r.error.message).toContain(rule);
    expect(JSON.stringify(tt)).toBe(before);
  });
});
