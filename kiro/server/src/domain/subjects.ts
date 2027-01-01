import type { DomainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";
import type { Subject, Teacher } from "./types.js";

export const NAME_MIN_LENGTH = 1;
export const NAME_MAX_LENGTH = 50;
export const LOAD_MIN = 1;
export const LOAD_MAX = 30;

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

function nextId(prefix: string, existing: { id: string }[]): string {
  const used = new Set(existing.map((e) => e.id));
  let n = existing.length + 1;
  while (used.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

function validateName(name: unknown, what: "subject" | "teacher"): Result<string, DomainError> {
  const trimmed = typeof name === "string" ? name.trim() : "";
  const length = trimmed.length;
  if (typeof name !== "string" || length < NAME_MIN_LENGTH || length > NAME_MAX_LENGTH) {
    return err({
      code: "INVALID_NAME_LENGTH",
      message: `The ${what} name must be ${NAME_MIN_LENGTH}-${NAME_MAX_LENGTH} characters after trimming (received ${length}).`,
      details: { min: NAME_MIN_LENGTH, max: NAME_MAX_LENGTH, length },
    });
  }
  return ok(trimmed);
}

export function addSubject(
  subjects: Subject[],
  name: string,
  weeklyLoad: number,
): Result<Subject[], DomainError> {
  const nameResult = validateName(name, "subject");
  if (!nameResult.ok) return nameResult;
  const trimmed = nameResult.value;

  if (!Number.isInteger(weeklyLoad) || weeklyLoad < LOAD_MIN || weeklyLoad > LOAD_MAX) {
    return err({
      code: "INVALID_WEEKLY_LOAD",
      message: `The weekly load must be a whole number from ${LOAD_MIN} to ${LOAD_MAX} (received ${String(weeklyLoad)}).`,
      details: { min: LOAD_MIN, max: LOAD_MAX, value: weeklyLoad },
    });
  }

  const key = normalizeName(trimmed);
  const duplicate = subjects.find((s) => normalizeName(s.name) === key);
  if (duplicate) {
    return err({
      code: "DUPLICATE_SUBJECT_NAME",
      message: `A subject named "${duplicate.name}" already exists.`,
      details: { name: trimmed, existingSubjectId: duplicate.id },
    });
  }

  const subject: Subject = {
    id: nextId("subj", subjects),
    name: trimmed,
    weeklyLoad,
    teacherId: null,
  };
  return ok([...subjects, subject]);
}

export function addTeacher(teachers: Teacher[], name: string): Result<Teacher[], DomainError> {
  const nameResult = validateName(name, "teacher");
  if (!nameResult.ok) return nameResult;
  const teacher: Teacher = { id: nextId("teach", teachers), name: nameResult.value };
  return ok([...teachers, teacher]);
}

export function assignTeacherToSubject(
  subjects: Subject[],
  teachers: Teacher[],
  subjectId: string,
  teacherId: string,
): Result<Subject[], DomainError> {
  const subjectMissing = !subjects.some((s) => s.id === subjectId);
  const teacherMissing = !teachers.some((t) => t.id === teacherId);
  if (subjectMissing || teacherMissing) {
    const missing: string[] = [];
    if (subjectMissing) missing.push(`subject "${subjectId}"`);
    if (teacherMissing) missing.push(`teacher "${teacherId}"`);
    return err({
      code: "ENTITY_NOT_FOUND",
      message: `Cannot assign teacher: ${missing.join(" and ")} does not exist.`,
      details: {
        missingSubjectId: subjectMissing ? subjectId : null,
        missingTeacherId: teacherMissing ? teacherId : null,
      },
    });
  }
  return ok(subjects.map((s) => (s.id === subjectId ? { ...s, teacherId } : s)));
}
