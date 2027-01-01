import type { DomainError } from "./errors.js";
import { FIXED_DAILY_SCHEDULE } from "./fixedDailySchedule.js";
import { err, ok, type Result } from "./result.js";
import type { DayOfWeek, SlotAssignment, Subject, Teacher, Timetable } from "./types.js";

export type ImportErrorCode = "MALFORMED_JSON" | "SCHEMA_VIOLATION";

export interface ImportError extends DomainError {
  code: ImportErrorCode;
  /** `path` is a JSON pointer (RFC 6901) to the first offending element; "" is the document root. */
  details: { path: string };
}

const DAYS: readonly DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

const VALID_PERIODS: ReadonlySet<number> = new Set(
  FIXED_DAILY_SCHEDULE.filter((b) => b.kind === "PERIOD").map((b) => b.periodNumber as number),
);

/** Serializes a timetable to the canonical JSON export shape. */
export function exportTimetable(timetable: Timetable): string {
  return JSON.stringify({
    subjects: timetable.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      weeklyLoad: s.weeklyLoad,
      teacherId: s.teacherId,
    })),
    teachers: timetable.teachers.map((t) => ({ id: t.id, name: t.name })),
    slots: timetable.slots.map((s) => ({
      day: s.day,
      periodNumber: s.periodNumber,
      subjectId: s.subjectId,
      teacherId: s.teacherId,
    })),
  });
}

class Violation {
  constructor(
    readonly path: string,
    readonly message: string,
  ) {}
}

const esc = (key: string | number): string => String(key).replace(/~/g, "~0").replace(/\//g, "~1");
const at = (base: string, key: string | number): string => `${base}/${esc(key)}`;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function requireField(obj: Record<string, unknown>, key: string, path: string): unknown {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) {
    throw new Violation(at(path, key), `Missing required field "${key}"`);
  }
  return obj[key];
}

function str(obj: Record<string, unknown>, key: string, path: string): string {
  const v = requireField(obj, key, path);
  if (typeof v !== "string") throw new Violation(at(path, key), `Field "${key}" must be a string`);
  return v;
}

function arr(root: Record<string, unknown>, key: string): unknown[] {
  const v = requireField(root, key, "");
  if (!Array.isArray(v)) throw new Violation(at("", key), `Field "${key}" must be an array`);
  return v;
}

function element(list: unknown[], key: string, i: number): Record<string, unknown> {
  const v = list[i];
  const path = at(at("", key), i);
  if (!isObject(v)) throw new Violation(path, `Element must be an object`);
  return v;
}

function parseSubject(obj: Record<string, unknown>, path: string): Subject {
  const id = str(obj, "id", path);
  const name = str(obj, "name", path);
  const load = requireField(obj, "weeklyLoad", path);
  if (typeof load !== "number" || !Number.isInteger(load)) {
    throw new Violation(at(path, "weeklyLoad"), `Field "weeklyLoad" must be a whole number`);
  }
  const teacherId = requireField(obj, "teacherId", path);
  if (teacherId !== null && typeof teacherId !== "string") {
    throw new Violation(at(path, "teacherId"), `Field "teacherId" must be a string or null`);
  }
  return { id, name, weeklyLoad: load, teacherId };
}

function parseTeacher(obj: Record<string, unknown>, path: string): Teacher {
  return { id: str(obj, "id", path), name: str(obj, "name", path) };
}

function parseSlot(obj: Record<string, unknown>, path: string): SlotAssignment {
  const day = requireField(obj, "day", path);
  if (typeof day !== "string" || !DAYS.includes(day as DayOfWeek)) {
    throw new Violation(at(path, "day"), `Field "day" must be one of ${DAYS.join(", ")}`);
  }
  const period = requireField(obj, "periodNumber", path);
  if (typeof period !== "number" || !Number.isInteger(period)) {
    throw new Violation(at(path, "periodNumber"), `Field "periodNumber" must be a whole number`);
  }
  if (!VALID_PERIODS.has(period)) {
    throw new Violation(
      at(path, "periodNumber"),
      `Period ${period} does not exist in the school day (valid: ${[...VALID_PERIODS].join(", ")})`,
    );
  }
  return {
    day: day as DayOfWeek,
    periodNumber: period,
    subjectId: str(obj, "subjectId", path),
    teacherId: str(obj, "teacherId", path),
  };
}

/**
 * Parses and validates JSON into a new Timetable. Never mutates anything;
 * on failure only an error value is returned.
 */
export function importTimetable(json: string): Result<Timetable, ImportError> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (e) {
    return err({
      code: "MALFORMED_JSON",
      message: `Malformed JSON: ${e instanceof Error ? e.message : String(e)}`,
      details: { path: "" },
    });
  }

  try {
    if (!isObject(parsed)) throw new Violation("", "Timetable must be a JSON object");

    const subjectsRaw = arr(parsed, "subjects");
    const subjects = subjectsRaw.map((_, i) =>
      parseSubject(element(subjectsRaw, "subjects", i), at("/subjects", i)),
    );
    const teachersRaw = arr(parsed, "teachers");
    const teachers = teachersRaw.map((_, i) =>
      parseTeacher(element(teachersRaw, "teachers", i), at("/teachers", i)),
    );
    const slotsRaw = arr(parsed, "slots");
    const slots = slotsRaw.map((_, i) =>
      parseSlot(element(slotsRaw, "slots", i), at("/slots", i)),
    );

    return ok({ subjects, teachers, slots });
  } catch (e) {
    if (e instanceof Violation) {
      return err({
        code: "SCHEMA_VIOLATION",
        message: `${e.message} at "${e.path}"`,
        details: { path: e.path },
      });
    }
    throw e;
  }
}
