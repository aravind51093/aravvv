import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { assignSlot, removeSlot, weeklyLoadBalance } from "./slots.js";
import type { DayOfWeek, Subject, Timetable } from "./types.js";

const NUM_RUNS = 100;
const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

const dayArb = fc.constantFrom(...DAYS);
const periodArb = fc.integer({ min: 1, max: 6 });
const teacherIds = ["t0", "t1", "t2"];

const subjectsArb = fc
  .array(
    fc.record({
      weeklyLoad: fc.integer({ min: 1, max: 30 }),
      teacherIdx: fc.option(fc.integer({ min: 0, max: 2 }), { nil: null }),
    }),
    { minLength: 1, maxLength: 6 },
  )
  .map((rows): Subject[] =>
    rows.map((r, i) => ({
      id: `s${i}`,
      name: `Subject${i}`,
      weeklyLoad: r.weeklyLoad,
      teacherId: r.teacherIdx === null ? null : teacherIds[r.teacherIdx]!,
    })),
  );

const attemptsArb = fc.array(
  fc.record({ day: dayArb, period: periodArb, subjectIdx: fc.nat(10) }),
  { maxLength: 40 },
);

/** Builds a valid timetable by applying random assignments through assignSlot, keeping successes. */
const timetableArb: fc.Arbitrary<Timetable> = fc.tuple(subjectsArb, attemptsArb).map(([subjects, attempts]) => {
  let tt: Timetable = { subjects, teachers: teacherIds.map((id) => ({ id, name: `Teacher ${id}` })), slots: [] };
  for (const a of attempts) {
    const r = assignSlot(tt, a.day, a.period, subjects[a.subjectIdx % subjects.length]!.id);
    if (r.ok) tt = r.value;
  }
  return tt;
});

const cellsOf = (tt: Timetable) => tt.slots.map((s) => `${s.day}-${s.periodNumber}`);
const isEmpty = (tt: Timetable, day: DayOfWeek, p: number) =>
  !tt.slots.some((s) => s.day === day && s.periodNumber === p);
const used = (tt: Timetable, id: string) => tt.slots.filter((s) => s.subjectId === id).length;

describe("slots properties", () => {
  // Feature: class-x-timetable, Property 8: Assigning an eligible subject to an empty slot succeeds
  it("Property 8: eligible assignment succeeds and leaves other slots unchanged", () => {
    // **Validates: Requirements 3.1, 3.2**
    fc.assert(
      fc.property(timetableArb, dayArb, periodArb, fc.nat(10), (tt, day, period, idx) => {
        const subject = tt.subjects[idx % tt.subjects.length]!;
        const eligible =
          isEmpty(tt, day, period) &&
          subject.teacherId !== null &&
          used(tt, subject.id) < subject.weeklyLoad &&
          !tt.slots.some((s) => s.day === day && s.subjectId === subject.id);
        fc.pre(eligible);
        const r = assignSlot(tt, day, period, subject.id);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.slots).toHaveLength(tt.slots.length + 1);
        expect(r.value.slots).toContainEqual({
          day,
          periodNumber: period,
          subjectId: subject.id,
          teacherId: subject.teacherId,
        });
        for (const s of tt.slots) expect(r.value.slots).toContainEqual(s);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 9: Assigning to an occupied slot is always rejected
  it("Property 9: occupied slot is rejected with day/period and unchanged", () => {
    // **Validates: Requirements 3.2, 3.3**
    fc.assert(
      fc.property(timetableArb, fc.nat(100), fc.nat(10), (tt, slotIdx, subjIdx) => {
        fc.pre(tt.slots.length > 0);
        const target = tt.slots[slotIdx % tt.slots.length]!;
        const other = tt.subjects[subjIdx % tt.subjects.length]!;
        fc.pre(other.id !== target.subjectId);
        const before = JSON.parse(JSON.stringify(tt));
        const r = assignSlot(tt, target.day, target.periodNumber, other.id);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.error.code).toBe("SLOT_OCCUPIED");
        expect(r.error.details).toMatchObject({ day: target.day, periodNumber: target.periodNumber });
        expect(tt).toEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 10: A teacher cannot be double-booked at the same day and period
  it("Property 10: no teacher is ever booked twice at the same day+period via assignSlot", () => {
    // **Validates: Requirements 3.4**
    // The direct TEACHER_CONFLICT error is unreachable through assignSlot: a day+period holds at most
    // one slot, and the SLOT_OCCUPIED check runs first, so no existing slot can share the target cell.
    // We therefore test the closest reachable invariant: after any sequence of assignments, no teacher
    // appears on two slots at the same day+period, and every rejected attempt leaves the timetable unchanged.
    fc.assert(
      fc.property(subjectsArb, attemptsArb, (subjects, attempts) => {
        let tt: Timetable = {
          subjects,
          teachers: teacherIds.map((id) => ({ id, name: `Teacher ${id}` })),
          slots: [],
        };
        for (const a of attempts) {
          const r = assignSlot(tt, a.day, a.period, subjects[a.subjectIdx % subjects.length]!.id);
          if (r.ok) tt = r.value;
          else expect(r.error.code).not.toBe("TEACHER_CONFLICT");
        }
        const keys = tt.slots.map((s) => `${s.teacherId}|${s.day}|${s.periodNumber}`);
        expect(new Set(keys).size).toBe(keys.length);
        expect(new Set(cellsOf(tt)).size).toBe(tt.slots.length);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 11: Assigning a subject with no teacher is always rejected
  it("Property 11: subject without teacher is rejected", () => {
    // **Validates: Requirements 3.5**
    fc.assert(
      fc.property(timetableArb, dayArb, periodArb, fc.nat(10), (tt, day, period, idx) => {
        const subject = tt.subjects[idx % tt.subjects.length]!;
        fc.pre(subject.teacherId === null && isEmpty(tt, day, period));
        const r = assignSlot(tt, day, period, subject.id);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe("SUBJECT_HAS_NO_TEACHER");
        expect(isEmpty(tt, day, period)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 12: Assigning beyond a subject's weekly load is always rejected
  it("Property 12: subject at weekly load is rejected", () => {
    // **Validates: Requirements 3.6**
    fc.assert(
      fc.property(timetableArb, dayArb, periodArb, fc.nat(10), (tt, day, period, idx) => {
        const subject = tt.subjects[idx % tt.subjects.length]!;
        fc.pre(subject.teacherId !== null && used(tt, subject.id) === subject.weeklyLoad && isEmpty(tt, day, period));
        const r = assignSlot(tt, day, period, subject.id);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe("WEEKLY_LOAD_REACHED");
        expect(isEmpty(tt, day, period)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 13: Manually assigning a subject twice on the same day is always rejected
  it("Property 13: same subject twice on one day is rejected", () => {
    // **Validates: Requirements 3.10**
    fc.assert(
      fc.property(timetableArb, fc.nat(100), periodArb, (tt, slotIdx, period) => {
        fc.pre(tt.slots.length > 0);
        const existing = tt.slots[slotIdx % tt.slots.length]!;
        const subject = tt.subjects.find((s) => s.id === existing.subjectId)!;
        fc.pre(isEmpty(tt, existing.day, period) && used(tt, subject.id) < subject.weeklyLoad);
        const r = assignSlot(tt, existing.day, period, subject.id);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.error.code).toBe("SUBJECT_ALREADY_ON_DAY");
        expect(isEmpty(tt, existing.day, period)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 14: Weekly load balance is computed consistently
  it("Property 14: load balance is sum, sum-30, and complete iff zero; stable across assign/remove", () => {
    // **Validates: Requirements 3.7, 3.8**
    fc.assert(
      fc.property(timetableArb, dayArb, periodArb, fc.nat(10), (tt, day, period, idx) => {
        const expectedSum = tt.subjects.reduce((a, s) => a + s.weeklyLoad, 0);
        const b = weeklyLoadBalance(tt);
        expect(b.sum).toBe(expectedSum);
        expect(b.totalSlots).toBe(30);
        expect(b.difference).toBe(expectedSum - 30);
        expect(b.isComplete).toBe(b.difference === 0);
        expect(weeklyLoadBalance(removeSlot(tt, day, period))).toEqual(b);
        const r = assignSlot(tt, day, period, tt.subjects[idx % tt.subjects.length]!.id);
        if (r.ok) expect(weeklyLoadBalance(r.value)).toEqual(b);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: class-x-timetable, Property 15: Removing a subject from a slot only affects that slot
  it("Property 15: removeSlot clears only the target slot", () => {
    // **Validates: Requirements 3.9**
    fc.assert(
      fc.property(timetableArb, fc.nat(100), (tt, slotIdx) => {
        fc.pre(tt.slots.length > 0);
        const target = tt.slots[slotIdx % tt.slots.length]!;
        const after = removeSlot(tt, target.day, target.periodNumber);
        expect(isEmpty(after, target.day, target.periodNumber)).toBe(true);
        expect(after.slots).toHaveLength(tt.slots.length - 1);
        for (const s of tt.slots) {
          if (s !== target) expect(after.slots).toContainEqual(s);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
