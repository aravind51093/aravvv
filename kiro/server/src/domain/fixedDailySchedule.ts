import type { DayOfWeek, TimeBlock, TimeOfDay } from "./types.js";

const t = (hour: number, minute = 0): TimeOfDay => ({ hour, minute });

const period = (periodNumber: number, start: TimeOfDay, end: TimeOfDay): TimeBlock => ({
  kind: "PERIOD",
  periodNumber,
  start,
  end,
});

const brk = (label: "Break" | "Lunch", start: TimeOfDay, end: TimeOfDay): TimeBlock => ({
  kind: "BREAK",
  label,
  start,
  end,
});

/**
 * The fixed school-day structure: 6 periods and 3 breaks, contiguous,
 * identical for every day. Not configurable.
 */
export const FIXED_DAILY_SCHEDULE: readonly TimeBlock[] = Object.freeze([
  period(1, t(9, 0), t(10, 0)),
  period(2, t(10, 0), t(11, 0)),
  brk("Break", t(11, 0), t(11, 15)),
  period(3, t(11, 15), t(12, 15)),
  brk("Lunch", t(12, 15), t(12, 45)),
  period(4, t(12, 45), t(13, 45)),
  period(5, t(13, 45), t(14, 45)),
  brk("Break", t(14, 45), t(15, 0)),
  period(6, t(15, 0), t(16, 0)),
]) as readonly TimeBlock[];

/** Returns the fixed schedule; identical for every day of the week. */
export function getDailySchedule(_day?: DayOfWeek): TimeBlock[] {
  return FIXED_DAILY_SCHEDULE.map((b) => ({
    ...b,
    start: { ...b.start },
    end: { ...b.end },
  }));
}

/** Formats a time of day as zero-padded `HH:MM`. */
export function formatTime(time: TimeOfDay): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(time.hour)}:${pad(time.minute)}`;
}
