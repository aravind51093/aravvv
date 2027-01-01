import type { DomainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";
import type { DayOfWeek, Timetable } from "./types.js";

export const TOTAL_SLOTS = 30;

const DAYS: readonly DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

export type SlotError = DomainError;

export interface LoadBalance {
  sum: number;
  totalSlots: 30;
  difference: number;
  isComplete: boolean;
}

const slotErr = (code: string, message: string, details?: Record<string, unknown>) =>
  err<SlotError>({ code, message, details });

/**
 * Manually assigns a subject to an empty slot (Req 3.1–3.6, 3.10).
 * Returns a new Timetable; the input is never mutated.
 */
export function assignSlot(
  timetable: Timetable,
  day: DayOfWeek,
  periodNumber: number,
  subjectId: string,
): Result<Timetable, SlotError> {
  if (!DAYS.includes(day) || !Number.isInteger(periodNumber) || periodNumber < 1 || periodNumber > 6) {
    return slotErr("INVALID_SLOT", `Slot ${String(day)} period ${String(periodNumber)} does not exist`, {
      day,
      periodNumber,
    });
  }

  const subject = timetable.subjects.find((s) => s.id === subjectId);
  if (!subject) {
    return slotErr("SUBJECT_NOT_FOUND", `Subject ${subjectId} does not exist`, { subjectId });
  }

  const occupant = timetable.slots.find((s) => s.day === day && s.periodNumber === periodNumber);
  if (occupant) {
    return slotErr(
      "SLOT_OCCUPIED",
      `Slot ${day} period ${periodNumber} is already occupied`,
      { day, periodNumber, subjectId: occupant.subjectId },
    );
  }

  if (subject.teacherId === null) {
    return slotErr("SUBJECT_HAS_NO_TEACHER", `Subject "${subject.name}" has no assigned teacher`, {
      subjectId,
    });
  }
  const teacherId = subject.teacherId;

  const used = timetable.slots.filter((s) => s.subjectId === subjectId).length;
  if (used >= subject.weeklyLoad) {
    return slotErr(
      "WEEKLY_LOAD_REACHED",
      `Subject "${subject.name}" has already reached its weekly load of ${subject.weeklyLoad}`,
      { subjectId, weeklyLoad: subject.weeklyLoad },
    );
  }

  const conflict = timetable.slots.find(
    (s) => s.day === day && s.periodNumber === periodNumber && s.teacherId === teacherId,
  );
  if (conflict) {
    const teacherName = timetable.teachers.find((t) => t.id === teacherId)?.name ?? teacherId;
    return slotErr(
      "TEACHER_CONFLICT",
      `Teacher ${teacherName} is already assigned on ${day} period ${periodNumber}`,
      { day, periodNumber, teacherId, teacherName },
    );
  }

  if (timetable.slots.some((s) => s.day === day && s.subjectId === subjectId)) {
    return slotErr(
      "SUBJECT_ALREADY_ON_DAY",
      `Subject "${subject.name}" is already scheduled on ${day}`,
      { day, subjectId },
    );
  }

  return ok({
    ...timetable,
    slots: [...timetable.slots, { day, periodNumber, subjectId, teacherId }],
  });
}

/** Clears a slot; all other slots are untouched (Req 3.9). */
export function removeSlot(timetable: Timetable, day: DayOfWeek, periodNumber: number): Timetable {
  return {
    ...timetable,
    slots: timetable.slots.filter((s) => !(s.day === day && s.periodNumber === periodNumber)),
  };
}

/** Weekly-load bookkeeping against the 30 available slots (Req 3.7, 3.8). */
export function weeklyLoadBalance(timetable: Timetable): LoadBalance {
  const sum = timetable.subjects.reduce((acc, s) => acc + s.weeklyLoad, 0);
  const difference = sum - TOTAL_SLOTS;
  return { sum, totalSlots: TOTAL_SLOTS, difference, isComplete: difference === 0 };
}
