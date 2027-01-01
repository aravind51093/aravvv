import type { Database } from "better-sqlite3";
import { exportTimetable, importTimetable } from "../domain/jsonCodec.js";
import type { Timetable } from "../domain/types.js";

export type LoadFailureReason = "no saved timetable" | "corrupt";

export type LoadResult =
  | { timetable: Timetable; reason: null }
  | { timetable: null; reason: LoadFailureReason };

/** Creates the snapshot table if it does not exist yet. */
export function initTimetableStore(db: Database): void {
  db.exec(`CREATE TABLE IF NOT EXISTS timetable_snapshot (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    saved_at TEXT NOT NULL,
    payload TEXT NOT NULL
  )`);
}

/**
 * Inserts a new snapshot row. Never updates or deletes existing rows, so a
 * failed save leaves the previous snapshot untouched. Rejects on failure.
 */
export async function saveTimetable(db: Database, timetable: Timetable): Promise<void> {
  initTimetableStore(db);
  const payload = exportTimetable(timetable);
  db.prepare("INSERT INTO timetable_snapshot (saved_at, payload) VALUES (?, ?)").run(
    new Date().toISOString(),
    payload,
  );
}

/**
 * Loads the most recent snapshot. Returns `timetable: null` with a reason when
 * no row exists or the latest row fails to parse/validate.
 */
export async function loadLatestTimetable(db: Database): Promise<LoadResult> {
  initTimetableStore(db);
  const row = db
    .prepare("SELECT payload FROM timetable_snapshot ORDER BY saved_at DESC, id DESC LIMIT 1")
    .get() as { payload: string } | undefined;
  if (!row) return { timetable: null, reason: "no saved timetable" };

  const parsed = importTimetable(row.payload);
  if (!parsed.ok) return { timetable: null, reason: "corrupt" };
  return { timetable: parsed.value, reason: null };
}
