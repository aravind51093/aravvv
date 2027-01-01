// Display-row builder for the student timetable view (Req 5.1-5.4).
// Types are defined locally; they mirror server/src/domain/types.ts.

export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI";

export interface TimeOfDay {
  hour: number;
  minute: number;
}

export interface TimeBlock {
  kind: "PERIOD" | "BREAK";
  periodNumber?: number;
  label?: "Break" | "Lunch";
  start: TimeOfDay;
  end: TimeOfDay;
}

export interface Subject {
  id: string;
  name: string;
  weeklyLoad: number;
  teacherId: string | null;
}

export interface Teacher {
  id: string;
  name: string;
}

export interface SlotAssignment {
  day: DayOfWeek;
  periodNumber: number;
  subjectId: string;
  teacherId: string;
}

export interface Timetable {
  subjects: Subject[];
  teachers: Teacher[];
  slots: SlotAssignment[];
}

export const DAYS: readonly DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

export const DAY_NAMES: Record<DayOfWeek, string> = {
  MON: "Monday",
  TUE: "Tuesday",
  WED: "Wednesday",
  THU: "Thursday",
  FRI: "Friday",
};

const t = (hour: number, minute: number): TimeOfDay => ({ hour, minute });

/** Local copy of the fixed daily schedule; callers may pass the one from GET /api/schedule. */
export const DEFAULT_SCHEDULE: readonly TimeBlock[] = [
  { kind: "PERIOD", periodNumber: 1, start: t(9, 0), end: t(10, 0) },
  { kind: "PERIOD", periodNumber: 2, start: t(10, 0), end: t(11, 0) },
  { kind: "BREAK", label: "Break", start: t(11, 0), end: t(11, 15) },
  { kind: "PERIOD", periodNumber: 3, start: t(11, 15), end: t(12, 15) },
  { kind: "BREAK", label: "Lunch", start: t(12, 15), end: t(12, 45) },
  { kind: "PERIOD", periodNumber: 4, start: t(12, 45), end: t(13, 45) },
  { kind: "PERIOD", periodNumber: 5, start: t(13, 45), end: t(14, 45) },
  { kind: "BREAK", label: "Break", start: t(14, 45), end: t(15, 0) },
  { kind: "PERIOD", periodNumber: 6, start: t(15, 0), end: t(16, 0) },
];

export interface PeriodRow {
  kind: "PERIOD";
  periodNumber: number;
  startTime: string;
  endTime: string;
  /** Subject name, or "Unassigned" for an empty slot. */
  subjectName: string;
  /** Teacher name, or null for an empty slot. */
  teacherName: string | null;
  assigned: boolean;
}

export interface BreakRow {
  kind: "BREAK";
  startTime: string;
  endTime: string;
  label: "Break" | "Lunch";
}

export type DisplayRow = PeriodRow | BreakRow;

export interface DayDisplay {
  day: DayOfWeek;
  dayName: string;
  rows: DisplayRow[];
}

export function formatTime(time: TimeOfDay): string {
  return `${String(time.hour).padStart(2, "0")}:${String(time.minute).padStart(2, "0")}`;
}

const minutes = (time: TimeOfDay): number => time.hour * 60 + time.minute;

export function buildDisplayRows(
  timetable: Timetable,
  schedule: readonly TimeBlock[] = DEFAULT_SCHEDULE,
): DayDisplay[] {
  const blocks = [...schedule].sort((a, b) => minutes(a.start) - minutes(b.start));
  const subjects = new Map(timetable.subjects.map((s) => [s.id, s]));
  const teachers = new Map(timetable.teachers.map((x) => [x.id, x]));

  return DAYS.map((day) => {
    const rows = blocks.map((block): DisplayRow => {
      const startTime = formatTime(block.start);
      const endTime = formatTime(block.end);
      if (block.kind === "BREAK") {
        return { kind: "BREAK", startTime, endTime, label: block.label ?? "Break" };
      }
      const periodNumber = block.periodNumber as number;
      const slot = timetable.slots.find((s) => s.day === day && s.periodNumber === periodNumber);
      const subject = slot ? subjects.get(slot.subjectId) : undefined;
      if (!slot || !subject) {
        return {
          kind: "PERIOD",
          periodNumber,
          startTime,
          endTime,
          subjectName: "Unassigned",
          teacherName: null,
          assigned: false,
        };
      }
      return {
        kind: "PERIOD",
        periodNumber,
        startTime,
        endTime,
        subjectName: subject.name,
        teacherName: teachers.get(slot.teacherId)?.name ?? "Unassigned",
        assigned: true,
      };
    });
    return { day, dayName: DAY_NAMES[day], rows };
  });
}
