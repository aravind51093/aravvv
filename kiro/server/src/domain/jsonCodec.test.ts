import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { exportTimetable, importTimetable } from "./jsonCodec.js";
import type { DayOfWeek, Timetable } from "./types.js";

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];
const RUNS = { numRuns: 100 };

const idArb = fc.string({ minLength: 1, maxLength: 8 });
const nameArb = fc.string({ minLength: 1, maxLength: 20 });

const subjectArb = fc.record({
  id: idArb,
  name: nameArb,
  weeklyLoad: fc.integer({ min: 1, max: 30 }),
  teacherId: fc.option(idArb, { nil: null }),
});
const teacherArb = fc.record({ id: idArb, name: nameArb });
const slotArb = fc.record({
  day: fc.constantFrom(...DAYS),
  periodNumber: fc.integer({ min: 1, max: 6 }),
  subjectId: idArb,
  teacherId: idArb,
});
const timetableArb: fc.Arbitrary<Timetable> = fc.record({
  subjects: fc.array(subjectArb, { maxLength: 6 }),
  teachers: fc.array(teacherArb, { maxLength: 6 }),
  slots: fc.array(slotArb, { maxLength: 10 }),
});

function expectRejected(json: string, code: "MALFORMED_JSON" | "SCHEMA_VIOLATION") {
  const before = json;
  const r = importTimetable(json);
  expect(json).toBe(before);
  expect(r.ok).toBe(false);
  if (r.ok) return;
  expect(r.error.code).toBe(code);
  expect(typeof r.error.details.path).toBe("string");
  return r.error;
}

describe("jsonCodec", () => {
  // Feature: class-x-timetable, Property 24: Malformed or schema-violating input is rejected without side effects
  // **Validates: Requirements 6.5, 6.6, 6.7**
  describe("Property 24: invalid input rejected", () => {
    it("rejects unparseable text with MALFORMED_JSON and a path", () => {
      const bad = fc
        .oneof(
          fc.string(),
          timetableArb.map((t) => exportTimetable(t).slice(0, -1)),
          timetableArb.map((t) => exportTimetable(t) + "}"),
        )
        .filter((s) => {
          try {
            JSON.parse(s);
            return false;
          } catch {
            return true;
          }
        });
      fc.assert(
        fc.property(bad, (s) => {
          expectRejected(s, "MALFORMED_JSON");
        }),
        RUNS,
      );
    });

    it("rejects non-object roots with SCHEMA_VIOLATION at the root", () => {
      const root = fc.oneof(
        fc.integer(),
        fc.string(),
        fc.boolean(),
        fc.constant(null),
        fc.array(fc.integer(), { maxLength: 3 }),
      );
      fc.assert(
        fc.property(root, (v) => {
          const e = expectRejected(JSON.stringify(v), "SCHEMA_VIOLATION");
          expect(e?.details.path).toBe("");
        }),
        RUNS,
      );
    });

    it("rejects missing top-level collections, pointing at the field", () => {
      fc.assert(
        fc.property(
          timetableArb,
          fc.constantFrom("subjects", "teachers", "slots"),
          (t, key) => {
            const obj: Record<string, unknown> = JSON.parse(exportTimetable(t));
            delete obj[key];
            const e = expectRejected(JSON.stringify(obj), "SCHEMA_VIOLATION");
            expect(e?.details.path).toBe(`/${key}`);
          },
        ),
        RUNS,
      );
    });

    it("rejects wrongly typed collections", () => {
      fc.assert(
        fc.property(
          timetableArb,
          fc.constantFrom("subjects", "teachers", "slots"),
          fc.oneof(fc.integer(), fc.string(), fc.constant(null), fc.constant({})),
          (t, key, bad) => {
            const obj: Record<string, unknown> = JSON.parse(exportTimetable(t));
            obj[key] = bad;
            const e = expectRejected(JSON.stringify(obj), "SCHEMA_VIOLATION");
            expect(e?.details.path).toBe(`/${key}`);
          },
        ),
        RUNS,
      );
    });

    it("rejects an invalid slot field and reports its path", () => {
      const corruption = fc.oneof(
        fc.record({ field: fc.constant("day"), value: fc.constantFrom("SAT", "mon", "", 3) }),
        fc.record({
          field: fc.constant("periodNumber"),
          value: fc.oneof(
            fc.integer({ min: 7, max: 100 }),
            fc.integer({ min: -100, max: 0 }),
            fc.constant(1.5),
            fc.constant("2"),
          ),
        }),
        fc.record({ field: fc.constant("subjectId"), value: fc.oneof(fc.integer(), fc.constant(null)) }),
      );
      fc.assert(
        fc.property(
          timetableArb.filter((t) => t.slots.length > 0),
          corruption,
          fc.nat(),
          (t, c, n) => {
            const i = n % t.slots.length;
            const obj = JSON.parse(exportTimetable(t));
            obj.slots[i][c.field] = c.value;
            const e = expectRejected(JSON.stringify(obj), "SCHEMA_VIOLATION");
            expect(e?.details.path).toBe(`/slots/${i}/${c.field}`);
          },
        ),
        RUNS,
      );
    });

    it("rejects an invalid subject weeklyLoad / missing field and reports its path", () => {
      fc.assert(
        fc.property(
          timetableArb.filter((t) => t.subjects.length > 0),
          fc.nat(),
          fc.oneof(fc.constant(2.5), fc.constant("3"), fc.constant(null)),
          (t, n, bad) => {
            const i = n % t.subjects.length;
            const obj = JSON.parse(exportTimetable(t));
            obj.subjects[i].weeklyLoad = bad;
            const e = expectRejected(JSON.stringify(obj), "SCHEMA_VIOLATION");
            expect(e?.details.path).toBe(`/subjects/${i}/weeklyLoad`);

            const obj2 = JSON.parse(exportTimetable(t));
            delete obj2.subjects[i].name;
            const e2 = expectRejected(JSON.stringify(obj2), "SCHEMA_VIOLATION");
            expect(e2?.details.path).toBe(`/subjects/${i}/name`);
          },
        ),
        RUNS,
      );
    });
  });

  // Feature: class-x-timetable, Property 25: Export/import round trip
  // **Validates: Requirements 6.8**
  describe("Property 25: export/import round trip", () => {
    it("exportTimetable(importTimetable(exportTimetable(t))) equals exportTimetable(t)", () => {
      fc.assert(
        fc.property(timetableArb, (t) => {
          const once = exportTimetable(t);
          const r = importTimetable(once);
          expect(r.ok).toBe(true);
          if (!r.ok) return;
          expect(exportTimetable(r.value)).toBe(once);
          expect(r.value).toEqual(t);
        }),
        RUNS,
      );
    });
  });
});
