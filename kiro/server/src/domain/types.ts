export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI";

/** 24h time, 00:00–23:59 */
export interface TimeOfDay {
  hour: number;
  minute: number;
}

export interface TimeBlock {
  kind: "PERIOD" | "BREAK";
  /** 1–6, present when kind === "PERIOD" */
  periodNumber?: number;
  /** present when kind === "BREAK" */
  label?: "Break" | "Lunch";
  start: TimeOfDay;
  end: TimeOfDay;
}

export interface Subject {
  id: string;
  /** 1–50 chars, trimmed */
  name: string;
  /** whole number 1–30 */
  weeklyLoad: number;
  /** null until assigned */
  teacherId: string | null;
}

export interface Teacher {
  id: string;
  /** 1–50 chars, trimmed */
  name: string;
}

export interface SlotAssignment {
  day: DayOfWeek;
  /** 1–6 */
  periodNumber: number;
  subjectId: string;
  teacherId: string;
}

export interface Timetable {
  subjects: Subject[];
  teachers: Teacher[];
  /** sparse: only occupied slots are present */
  slots: SlotAssignment[];
}
