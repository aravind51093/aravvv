import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportTimetable } from "../domain/jsonCodec.js";
import type { DayOfWeek, Timetable } from "../domain/types.js";
import { initTimetableStore, loadLatestTimetable, saveTimetable } from "./timetableStore.js";

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

function makeTimetable(subjects: number, teachers: number, slots: number): Timetable {
  return {
    subjects: Array.from({ length: subjects }, (_, i) => ({
      id: `s${i}`,
      name: `Subject ${i}`,
      weeklyLoad: 1 + (i % 6),
      teacherId: `t${i % teachers}`,
    })),
    teachers: Array.from({ length: teachers }, (_, i) => ({ id: `t${i}`, name: `Teacher ${i}` })),
    slots: Array.from({ length: slots }, (_, i) => ({
      day: DAYS[i % 5]!,
      periodNumber: 1 + (Math.floor(i / 5) % 6),
      subjectId: `s${i % subjects}`,
      teacherId: `t${i % teachers}`,
    })),
  };
}

describe("timetableStore integration", () => {
  let dir: string;
  let db: Database.Database;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "ttstore-"));
    db = new Database(path.join(dir, "test.db"));
    initTimetableStore(db);
  });

  afterEach(() => {
    if (db.open) db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("round-trips a saved timetable, saving in under 2 seconds", async () => {
    const tt = makeTimetable(10, 20, 30);
    const start = Date.now();
    await saveTimetable(db, tt);
    expect(Date.now() - start).toBeLessThan(2000);

    const loaded = await loadLatestTimetable(db);
    expect(loaded.reason).toBeNull();
    expect(loaded.timetable).toEqual(tt);
  });

  it("keeps the previous snapshot loadable when a save fails", async () => {
    const first = makeTimetable(3, 3, 6);
    await saveTimetable(db, first);

    db.exec(`CREATE TRIGGER fail_insert BEFORE INSERT ON timetable_snapshot
             BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`);
    await expect(saveTimetable(db, makeTimetable(5, 5, 10))).rejects.toThrow(/simulated failure/);
    db.exec("DROP TRIGGER fail_insert");

    const loaded = await loadLatestTimetable(db);
    expect(loaded.timetable).toEqual(first);
  });

  it("keeps the previous snapshot loadable after a failed save on a closed connection", async () => {
    const first = makeTimetable(2, 2, 4);
    await saveTimetable(db, first);
    db.close();
    await expect(saveTimetable(db, makeTimetable(4, 4, 8))).rejects.toThrow();

    const reopened = new Database(path.join(dir, "test.db"));
    try {
      expect((await loadLatestTimetable(reopened)).timetable).toEqual(first);
    } finally {
      reopened.close();
    }
  });

  it("reports 'no saved timetable' for an empty database", async () => {
    expect(await loadLatestTimetable(db)).toEqual({ timetable: null, reason: "no saved timetable" });
  });

  it("reports 'corrupt' when the latest row has a garbage payload", async () => {
    await saveTimetable(db, makeTimetable(2, 2, 2));
    db.prepare("INSERT INTO timetable_snapshot (saved_at, payload) VALUES (?, ?)").run(
      new Date(Date.now() + 1000).toISOString(),
      "{not json",
    );
    expect(await loadLatestTimetable(db)).toEqual({ timetable: null, reason: "corrupt" });
  });

  it("exports 10 subjects, 20 teachers, 60 slots within 2 seconds", () => {
    const tt = makeTimetable(10, 20, 60);
    const start = Date.now();
    const json = exportTimetable(tt);
    expect(Date.now() - start).toBeLessThan(2000);
    expect(JSON.parse(json).slots).toHaveLength(60);
  });
});
