import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addSubject, addTeacher, assignTeacherToSubject } from "./subjects.js";
import type { Subject, Teacher } from "./types.js";

const RUNS = { numRuns: 100 };

const wordArb = fc.stringMatching(/^[A-Za-z0-9]{1,10}$/);
// Valid trimmed name: 1-50 chars, no leading/trailing whitespace.
const nameArb = fc
  .array(wordArb, { minLength: 1, maxLength: 4 })
  .map((w) => w.join(" "))
  .filter((s) => s.length <= 50);
const wsArb = fc.stringMatching(/^[ \t\n]{0,4}$/);
const loadArb = fc.integer({ min: 1, max: 30 });

const subjectsArb: fc.Arbitrary<Subject[]> = fc
  .uniqueArray(nameArb, {
    maxLength: 6,
    selector: (n) => n.toLowerCase(),
  })
  .chain((names) =>
    fc.array(loadArb, { minLength: names.length, maxLength: names.length }).map((loads) =>
      names.map((name, i) => ({
        id: `subj-${i + 1}`,
        name,
        weeklyLoad: loads[i]!,
        teacherId: null,
      })),
    ),
  );

const teachersArb: fc.Arbitrary<Teacher[]> = fc
  .array(nameArb, { minLength: 1, maxLength: 5 })
  .map((names) => names.map((name, i) => ({ id: `teach-${i + 1}`, name })));

describe("subjects domain", () => {
  // Feature: class-x-timetable, Property 2: Adding a valid subject stores it and makes it retrievable
  it("Property 2: valid subject is added once, existing unchanged", () => {
    fc.assert(
      fc.property(subjectsArb, nameArb, wsArb, wsArb, loadArb, (existing, name, l, r, load) => {
        fc.pre(!existing.some((s) => s.name.toLowerCase() === name.toLowerCase()));
        const snapshot = JSON.parse(JSON.stringify(existing));
        const res = addSubject(existing, `${l}${name}${r}`, load);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.value).toHaveLength(existing.length + 1);
        expect(res.value.slice(0, existing.length)).toEqual(snapshot);
        const added = res.value[res.value.length - 1]!;
        expect(added.name).toBe(name);
        expect(added.weeklyLoad).toBe(load);
        expect(new Set(res.value.map((s) => s.id)).size).toBe(res.value.length);
      }),
      RUNS,
    );
  });

  // Feature: class-x-timetable, Property 3: Teacher assignment replaces the prior teacher and allows one teacher on many subjects
  it("Property 3: assignment replaces prior teacher; one teacher can teach many subjects", () => {
    fc.assert(
      fc.property(
        subjectsArb.filter((s) => s.length >= 2),
        teachersArb,
        fc.array(fc.nat(), { minLength: 1, maxLength: 8 }),
        (subjects, teachers, picks) => {
          let current = subjects;
          const target = subjects[0]!.id;
          for (const p of picks) {
            const t = teachers[p % teachers.length]!;
            const res = assignTeacherToSubject(current, teachers, target, t.id);
            expect(res.ok).toBe(true);
            if (!res.ok) return;
            current = res.value;
            expect(current.find((s) => s.id === target)!.teacherId).toBe(t.id);
          }
          // same teacher on many subjects
          const t0 = teachers[0]!.id;
          for (const s of subjects) {
            const res = assignTeacherToSubject(current, teachers, s.id, t0);
            expect(res.ok).toBe(true);
            if (!res.ok) return;
            current = res.value;
          }
          expect(current.every((s) => s.teacherId === t0)).toBe(true);
        },
      ),
      RUNS,
    );
  });

  // Feature: class-x-timetable, Property 4: Duplicate subject names are always rejected
  it("Property 4: case/whitespace variants of existing names are rejected", () => {
    fc.assert(
      fc.property(
        subjectsArb.filter((s) => s.length >= 1),
        fc.nat(),
        fc.array(fc.boolean(), { minLength: 50, maxLength: 50 }),
        wsArb,
        wsArb,
        loadArb,
        (subjects, idx, flips, l, r, load) => {
          const orig = subjects[idx % subjects.length]!;
          const variant = [...orig.name]
            .map((c, i) => (flips[i] ? c.toUpperCase() : c.toLowerCase()))
            .join("");
          const snapshot = JSON.parse(JSON.stringify(subjects));
          const res = addSubject(subjects, `${l}${variant}${r}`, load);
          expect(res.ok).toBe(false);
          if (res.ok) return;
          expect(res.error.code).toBe("DUPLICATE_SUBJECT_NAME");
          expect(subjects).toEqual(snapshot);
        },
      ),
      RUNS,
    );
  });

  // Feature: class-x-timetable, Property 5: Invalid weekly load is always rejected
  it("Property 5: non-integer or out-of-range loads are rejected with range 1-30", () => {
    const badLoad = fc.oneof(
      fc.integer({ max: 0 }),
      fc.integer({ min: 31 }),
      fc.double({ noInteger: true }),
      fc.constantFrom(NaN, Infinity, -Infinity),
    );
    fc.assert(
      fc.property(subjectsArb, nameArb, badLoad, (subjects, name, load) => {
        fc.pre(!subjects.some((s) => s.name.toLowerCase() === name.toLowerCase()));
        const snapshot = JSON.parse(JSON.stringify(subjects));
        const res = addSubject(subjects, name, load);
        expect(res.ok).toBe(false);
        if (res.ok) return;
        expect(res.error.code).toBe("INVALID_WEEKLY_LOAD");
        expect(res.error.details).toMatchObject({ min: 1, max: 30 });
        expect(subjects).toEqual(snapshot);
      }),
      RUNS,
    );
  });

  // Feature: class-x-timetable, Property 6: Invalid subject or teacher name is always rejected
  it("Property 6: empty, whitespace-only, or >50-char names are rejected", () => {
    const badName = fc.oneof(
      wsArb,
      fc.stringMatching(/^[A-Za-z]{51,80}$/),
      fc
        .tuple(wsArb, fc.stringMatching(/^[A-Za-z]{51,70}$/), wsArb)
        .map(([a, b, c]) => a + b + c),
    );
    fc.assert(
      fc.property(subjectsArb, teachersArb, badName, loadArb, (subjects, teachers, name, load) => {
        const sSnap = JSON.parse(JSON.stringify(subjects));
        const tSnap = JSON.parse(JSON.stringify(teachers));
        const s = addSubject(subjects, name, load);
        const t = addTeacher(teachers, name);
        for (const res of [s, t]) {
          expect(res.ok).toBe(false);
          if (res.ok) continue;
          expect(res.error.code).toBe("INVALID_NAME_LENGTH");
          expect(res.error.details).toMatchObject({ min: 1, max: 50 });
        }
        expect(subjects).toEqual(sSnap);
        expect(teachers).toEqual(tSnap);
      }),
      RUNS,
    );
  });

  // Feature: class-x-timetable, Property 7: Teacher assignment to a nonexistent subject or teacher is always rejected
  it("Property 7: assignment with missing subject and/or teacher is rejected", () => {
    fc.assert(
      fc.property(
        subjectsArb,
        teachersArb,
        fc.boolean(),
        fc.boolean(),
        fc.nat(),
        (subjects, teachers, missS, missT, pick) => {
          fc.pre(missS || missT || subjects.length > 0);
          fc.pre(missS || subjects.length > 0);
          const subjectId = missS ? "subj-missing" : subjects[pick % subjects.length]!.id;
          const teacherId = missT ? "teach-missing" : teachers[pick % teachers.length]!.id;
          fc.pre(missS || missT);
          const snapshot = JSON.parse(JSON.stringify(subjects));
          const res = assignTeacherToSubject(subjects, teachers, subjectId, teacherId);
          expect(res.ok).toBe(false);
          if (res.ok) return;
          expect(res.error.code).toBe("ENTITY_NOT_FOUND");
          const d = res.error.details as {
            missingSubjectId: string | null;
            missingTeacherId: string | null;
          };
          expect(d.missingSubjectId).toBe(missS ? subjectId : null);
          expect(d.missingTeacherId).toBe(missT ? teacherId : null);
          expect(subjects).toEqual(snapshot);
        },
      ),
      RUNS,
    );
  });

  // Task 2.8
  it("adds Tamil, English, Maths, Science, History, Geography successfully", () => {
    let subjects: Subject[] = [];
    for (const name of ["Tamil", "English", "Maths", "Science", "History", "Geography"]) {
      const res = addSubject(subjects, name, 5);
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      subjects = res.value;
    }
    expect(subjects.map((s) => s.name)).toEqual([
      "Tamil",
      "English",
      "Maths",
      "Science",
      "History",
      "Geography",
    ]);
  });
});
