import type { DomainError } from "./errors.js";
import { err, ok, type Result } from "./result.js";
import { TOTAL_SLOTS, weeklyLoadBalance } from "./slots.js";
import type { DayOfWeek, SlotAssignment, Timetable } from "./types.js";

const DAYS: readonly DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];
const PERIODS_PER_DAY = 6;
const MAX_PER_SUBJECT_PER_DAY = 2;

export type GenerationError = DomainError;

export type BlockingRule = "WEEKLY_LOAD" | "TEACHER_CONFLICT" | "MAX_TWO_PER_DAY";

export interface GenerationSuccess {
  timetable: Timetable;
  filledCount: number;
}

export interface GenerationOptions {
  /** Wall-clock budget for the search; default 30 000 ms (Req 4.7). */
  timeBudgetMs?: number;
}

const genErr = (code: string, message: string, details?: Record<string, unknown>) =>
  err<GenerationError>({ code, message, details });

const slotRef = (s: SlotAssignment) => ({
  day: s.day,
  periodNumber: s.periodNumber,
  subjectId: s.subjectId,
  teacherId: s.teacherId,
});

/** Req 4.5 / 4.6 pre-checks. Returns an error or null. */
function precheck(timetable: Timetable): GenerationError | null {
  const { difference } = weeklyLoadBalance(timetable);
  if (difference !== 0) {
    return {
      code: "WEEKLY_LOAD_SUM_MISMATCH",
      message: `Weekly loads sum to ${TOTAL_SLOTS + difference}, which differs from ${TOTAL_SLOTS} by ${difference}`,
      details: { difference },
    };
  }

  // Teacher conflict: same teacher in two slots at the same day+period.
  const byCell = new Map<string, SlotAssignment>();
  for (const s of timetable.slots) {
    const key = `${s.day}|${s.periodNumber}|${s.teacherId}`;
    const prev = byCell.get(key);
    if (prev) {
      return {
        code: "MANUAL_TEACHER_CONFLICT",
        message: `Existing assignments double-book teacher ${s.teacherId} on ${s.day} period ${s.periodNumber}`,
        details: { rule: "TEACHER_CONFLICT", slots: [slotRef(prev), slotRef(s)] },
      };
    }
    byCell.set(key, s);
  }

  // Max 2 appearances of a subject per day.
  const byDay = new Map<string, SlotAssignment[]>();
  for (const s of timetable.slots) {
    const key = `${s.day}|${s.subjectId}`;
    const list = byDay.get(key) ?? [];
    list.push(s);
    byDay.set(key, list);
    if (list.length > MAX_PER_SUBJECT_PER_DAY) {
      return {
        code: "MANUAL_MAX_TWO_PER_DAY",
        message: `Subject ${s.subjectId} appears more than ${MAX_PER_SUBJECT_PER_DAY} times on ${s.day}`,
        details: { rule: "MAX_TWO_PER_DAY", slots: list.map(slotRef) },
      };
    }
  }

  // Weekly load exceeded.
  for (const subject of timetable.subjects) {
    const used = timetable.slots.filter((s) => s.subjectId === subject.id);
    if (used.length > subject.weeklyLoad) {
      return {
        code: "MANUAL_WEEKLY_LOAD_EXCEEDED",
        message: `Subject "${subject.name}" has ${used.length} assigned slots but a weekly load of ${subject.weeklyLoad}`,
        details: { rule: "WEEKLY_LOAD", subjectId: subject.id, slots: used.map(slotRef) },
      };
    }
  }

  return null;
}

/**
 * Fills all empty slots by backtracking search on a scratch copy (Req 4.1–4.8).
 * The input timetable is never mutated; on any failure it is left as-is.
 */
export function generateTimetable(
  timetable: Timetable,
  options: GenerationOptions = {},
): Result<GenerationSuccess, GenerationError> {
  const { timeBudgetMs = 30000 } = options;

  const pre = precheck(timetable);
  if (pre) return err(pre);

  // Subjects that still need slots must have a teacher to record in the slot.
  const subjectIdx = new Map<string, number>();
  timetable.subjects.forEach((s, i) => subjectIdx.set(s.id, i));
  const remaining = timetable.subjects.map((s) => s.weeklyLoad);
  const dayCount = DAYS.map(() => timetable.subjects.map(() => 0));
  const busy = new Map<string, Set<string>>();
  const occupied = new Set<string>();

  for (const s of timetable.slots) {
    const i = subjectIdx.get(s.subjectId);
    if (i !== undefined) {
      remaining[i] = (remaining[i] ?? 0) - 1;
      const d = DAYS.indexOf(s.day);
      const row = dayCount[d];
      if (row) row[i] = (row[i] ?? 0) + 1;
    }
    const key = `${s.day}|${s.periodNumber}`;
    occupied.add(key);
    if (!busy.has(key)) busy.set(key, new Set());
    busy.get(key)?.add(s.teacherId);
  }

  for (const [i, subject] of timetable.subjects.entries()) {
    if ((remaining[i] ?? 0) > 0 && subject.teacherId === null) {
      return genErr("SUBJECT_HAS_NO_TEACHER", `Subject "${subject.name}" has no assigned teacher`, {
        subjectId: subject.id,
      });
    }
  }

  const cells: { d: number; day: DayOfWeek; period: number }[] = [];
  DAYS.forEach((day, d) => {
    for (let period = 1; period <= PERIODS_PER_DAY; period++) {
      if (!occupied.has(`${day}|${period}`)) cells.push({ d, day, period });
    }
  });

  const generated: SlotAssignment[] = [];
  let blocking: BlockingRule | null = null;
  const noteBlock = (rule: BlockingRule) => {
    if (blocking === null) blocking = rule;
  };
  const deadline = Date.now() + timeBudgetMs;
  let timedOut = false;

  // Upper bound on how many more slots subject i can still take in cells[pos..].
  const capacityLeft = (i: number, pos: number): number => {
    const cellsPerDay = new Array<number>(DAYS.length).fill(0);
    for (let p = pos; p < cells.length; p++) {
      const c = cells[p];
      if (c) cellsPerDay[c.d] = (cellsPerDay[c.d] ?? 0) + 1;
    }
    let cap = 0;
    for (let d = 0; d < DAYS.length; d++) {
      const room = MAX_PER_SUBJECT_PER_DAY - (dayCount[d]?.[i] ?? 0);
      cap += Math.max(0, Math.min(room, cellsPerDay[d] ?? 0));
    }
    return cap;
  };

  const search = (pos: number): boolean => {
    if (Date.now() > deadline) {
      timedOut = true;
      return false;
    }
    if (pos === cells.length) return remaining.every((r) => r === 0);

    for (let i = 0; i < timetable.subjects.length; i++) {
      if ((remaining[i] ?? 0) > capacityLeft(i, pos)) {
        noteBlock("MAX_TWO_PER_DAY");
        return false;
      }
    }

    const cell = cells[pos];
    if (!cell) return false;
    const key = `${cell.day}|${cell.period}`;
    const teachersBusy = busy.get(key) ?? new Set<string>();

    // Try subjects with the most remaining slots first.
    const order = timetable.subjects
      .map((_, i) => i)
      .filter((i) => (remaining[i] ?? 0) > 0)
      .sort((a, b) => (remaining[b] ?? 0) - (remaining[a] ?? 0));

    if (order.length === 0) {
      noteBlock("WEEKLY_LOAD");
      return false;
    }

    let teacherBlocked = 0;
    let dayBlocked = 0;
    for (const i of order) {
      const subject = timetable.subjects[i];
      if (!subject || subject.teacherId === null) continue;
      if ((dayCount[cell.d]?.[i] ?? 0) >= MAX_PER_SUBJECT_PER_DAY) {
        dayBlocked++;
        continue;
      }
      if (teachersBusy.has(subject.teacherId)) {
        teacherBlocked++;
        continue;
      }

      remaining[i] = (remaining[i] ?? 0) - 1;
      const row = dayCount[cell.d];
      if (row) row[i] = (row[i] ?? 0) + 1;
      teachersBusy.add(subject.teacherId);
      busy.set(key, teachersBusy);
      generated.push({
        day: cell.day,
        periodNumber: cell.period,
        subjectId: subject.id,
        teacherId: subject.teacherId,
      });

      if (search(pos + 1)) return true;

      generated.pop();
      teachersBusy.delete(subject.teacherId);
      remaining[i] = (remaining[i] ?? 0) + 1;
      if (row) row[i] = (row[i] ?? 0) - 1;
      if (timedOut) return false;
    }

    // Dead end at this cell: record the first rule that eliminated every candidate.
    if (teacherBlocked > 0 && dayBlocked === 0) noteBlock("TEACHER_CONFLICT");
    else if (dayBlocked > 0) noteBlock("MAX_TWO_PER_DAY");
    else noteBlock("WEEKLY_LOAD");
    return false;
  };

  const found = search(0);

  if (!found) {
    const rule: BlockingRule = blocking ?? "WEEKLY_LOAD";
    return genErr(
      timedOut ? "GENERATION_TIMEOUT" : "GENERATION_INFEASIBLE",
      timedOut
        ? `No timetable found within ${timeBudgetMs} ms; blocking rule: ${rule}`
        : `No timetable satisfies the constraints; blocking rule: ${rule}`,
      { rule, timeBudgetMs },
    );
  }

  return ok({
    timetable: { ...timetable, slots: [...timetable.slots, ...generated] },
    filledCount: generated.length,
  });
}
