import express, { Router, type ErrorRequestHandler, type Request, type Response } from "express";
import type { Database } from "better-sqlite3";
import type { DomainError } from "../domain/errors.js";
import { getDailySchedule } from "../domain/fixedDailySchedule.js";
import { generateTimetable, type GenerationOptions } from "../domain/generation.js";
import { exportTimetable, importTimetable } from "../domain/jsonCodec.js";
import type { Result } from "../domain/result.js";
import { assignSlot, removeSlot } from "../domain/slots.js";
import { addSubject, addTeacher, assignTeacherToSubject } from "../domain/subjects.js";
import type { DayOfWeek, Timetable } from "../domain/types.js";
import { loadLatestTimetable, saveTimetable } from "../store/timetableStore.js";

const DAYS: readonly string[] = ["MON", "TUE", "WED", "THU", "FRI"];
const NOT_FOUND_CODES = new Set(["ENTITY_NOT_FOUND", "SUBJECT_NOT_FOUND", "NO_TIMETABLE"]);

export interface ApiOptions {
  db: Database;
  generation?: GenerationOptions;
}

function statusFor(error: DomainError): number {
  if (error.code === "SAVE_FAILED") return 500;
  return NOT_FOUND_CODES.has(error.code) ? 404 : 400;
}

function sendError(res: Response, error: DomainError): void {
  res.status(statusFor(error)).json({
    error: { code: error.code, message: error.message, details: error.details ?? {} },
  });
}

/**
 * Creates the API router. Loads the latest saved timetable first (Req 6.3, 6.4);
 * `current` is the in-memory working copy that mutating endpoints replace only
 * after a fully successful domain operation.
 */
export async function createApiRouter(options: ApiOptions): Promise<Router> {
  const { db } = options;
  const loaded = await loadLatestTimetable(db);
  let current: Timetable | null = loaded.timetable;
  let missingReason: string | null = loaded.reason;

  const working = (): Timetable => current ?? { subjects: [], teachers: [], slots: [] };
  const commit = (t: Timetable): Timetable => {
    current = t;
    missingReason = null;
    return t;
  };
  const apply = <T>(res: Response, result: Result<T, DomainError>, onOk: (v: T) => unknown, status = 200) => {
    if (!result.ok) return sendError(res, result.error);
    res.status(status).json(onOk(result.value));
  };

  const router = Router();
  router.use(express.json({ limit: "1mb" }));
  router.use(express.text({ type: "text/plain", limit: "1mb" }));

  router.get("/timetable", (_req, res) => {
    if (!current) {
      res.status(404).json({
        error: { code: "NO_TIMETABLE", message: "No timetable is available.", details: {} },
        reason: missingReason ?? "no saved timetable",
      });
      return;
    }
    res.json(current);
  });

  router.get("/schedule", (_req, res) => {
    res.json(getDailySchedule());
  });

  router.post("/subjects", (req, res) => {
    const { name, weeklyLoad } = (req.body ?? {}) as { name?: unknown; weeklyLoad?: unknown };
    const t = working();
    apply(
      res,
      addSubject(t.subjects, name as string, weeklyLoad as number),
      (subjects) => commit({ ...t, subjects }),
      201,
    );
  });

  router.post("/subjects/:id/teacher", (req, res) => {
    const { teacherId } = (req.body ?? {}) as { teacherId?: unknown };
    const t = working();
    apply(res, assignTeacherToSubject(t.subjects, t.teachers, req.params.id, teacherId as string), (subjects) =>
      commit({ ...t, subjects }),
    );
  });

  router.post("/teachers", (req, res) => {
    const { name } = (req.body ?? {}) as { name?: unknown };
    const t = working();
    apply(res, addTeacher(t.teachers, name as string), (teachers) => commit({ ...t, teachers }), 201);
  });

  const parseSlot = (req: Request, res: Response): { day: DayOfWeek; period: number } | null => {
    const day = req.params.day as string;
    const period = Number(req.params.period);
    if (!DAYS.includes(day) || !Number.isInteger(period) || period < 1 || period > 6) {
      sendError(res, {
        code: "INVALID_SLOT",
        message: `Slot ${day} period ${req.params.period} does not exist`,
        details: { day, period: req.params.period },
      });
      return null;
    }
    return { day: day as DayOfWeek, period };
  };

  router.put("/slots/:day/:period", (req, res) => {
    const slot = parseSlot(req, res);
    if (!slot) return;
    const { subjectId } = (req.body ?? {}) as { subjectId?: unknown };
    apply(res, assignSlot(working(), slot.day, slot.period, subjectId as string), commit);
  });

  router.delete("/slots/:day/:period", (req, res) => {
    const slot = parseSlot(req, res);
    if (!slot) return;
    res.json(commit(removeSlot(working(), slot.day, slot.period)));
  });

  router.post("/timetable/generate", (_req, res) => {
    apply(res, generateTimetable(working(), options.generation), (r) => ({
      ...commit(r.timetable),
      filledCount: r.filledCount,
    }));
  });

  router.post("/timetable/save", async (_req, res) => {
    const t = working();
    try {
      await saveTimetable(db, t);
    } catch (e) {
      sendError(res, {
        code: "SAVE_FAILED",
        message: `The timetable could not be saved: ${e instanceof Error ? e.message : String(e)}`,
      });
      return;
    }
    commit(t);
    res.json(t);
  });

  router.get("/timetable/export", (_req, res) => {
    res.type("application/json").send(exportTimetable(working()));
  });

  router.post("/timetable/import", (req, res) => {
    const body: unknown = req.body;
    const json = typeof body === "string" ? body : JSON.stringify(body ?? null);
    apply(res, importTimetable(json), commit);
  });

  // Malformed JSON request bodies on any route.
  const bodyErrors: ErrorRequestHandler = (e, req, res, next) => {
    if (e && (e as { type?: string }).type === "entity.parse.failed") {
      sendError(res, {
        code: "MALFORMED_JSON",
        message: `Malformed JSON: ${(e as Error).message}`,
        details: { path: "" },
      });
      return;
    }
    next(e);
  };
  router.use(bodyErrors);

  return router;
}
