// Administrator UI: subjects & teachers, slot grid, generate, save, export/import.
// Each section is a thin form over an API endpoint; errors are rendered inline.
import { useCallback, useEffect, useState } from "react";
import { fetchSchedule, fetchTimetable, request, type ApiErrorBody, type ApiResult } from "./api";
import {
  DAYS,
  DAY_NAMES,
  DEFAULT_SCHEDULE,
  formatTime,
  type DayOfWeek,
  type TimeBlock,
  type Timetable,
} from "./lib/displayRows";

export interface AdminAppProps {
  fetchFn?: typeof fetch;
}

const EMPTY: Timetable = { subjects: [], teachers: [], slots: [] };
const TOTAL_SLOTS = 30;

function isTimetable(v: unknown): v is Timetable {
  const t = v as Partial<Timetable> | null;
  return !!t && typeof t === "object" && Array.isArray(t.subjects) && Array.isArray(t.teachers) && Array.isArray(t.slots);
}

/** Extracts a timetable from either a bare Timetable or `{ timetable }` response. */
function extractTimetable(v: unknown): Timetable | null {
  if (isTimetable(v)) return v;
  const inner = (v as { timetable?: unknown } | null)?.timetable;
  return isTimetable(inner) ? inner : null;
}

function ErrorText({ error }: { error: ApiErrorBody | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="error">
      {error.message}
      {error.details && Object.keys(error.details).length > 0 ? ` (${JSON.stringify(error.details)})` : ""}
    </p>
  );
}

export function AdminApp({ fetchFn }: AdminAppProps) {
  const [timetable, setTimetable] = useState<Timetable>(EMPTY);
  const [schedule, setSchedule] = useState<readonly TimeBlock[]>(DEFAULT_SCHEDULE);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [subjectName, setSubjectName] = useState("");
  const [weeklyLoad, setWeeklyLoad] = useState("1");
  const [teacherName, setTeacherName] = useState("");
  const [assignSubjectId, setAssignSubjectId] = useState("");
  const [assignTeacherId, setAssignTeacherId] = useState("");
  const [importText, setImportText] = useState("");
  const [exportText, setExportText] = useState("");

  // One inline error per section.
  const [errors, setErrors] = useState<Record<string, ApiErrorBody | null>>({});
  const [generateResult, setGenerateResult] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const setError = (section: string, error: ApiErrorBody | null) =>
    setErrors((prev) => ({ ...prev, [section]: error }));

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [result, sched] = await Promise.all([fetchTimetable(fetchFn), fetchSchedule(fetchFn)]);
      if (cancelled) return;
      if (sched) setSchedule(sched);
      if (result.status === "ok") setTimetable(result.timetable);
      else if (result.status === "error") setLoadError(result.message);
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchFn]);

  /** Runs a request; on success applies any returned timetable, on failure shows the error inline. */
  const run = useCallback(
    async <T,>(
      section: string,
      method: string,
      path: string,
      body?: unknown,
      rawText = false,
    ): Promise<ApiResult<T>> => {
      const result = await request<T>(method, path, body, fetchFn, rawText);
      if (result.ok) {
        setError(section, null);
        const tt = extractTimetable(result.value);
        if (tt) setTimetable(tt);
      } else {
        setError(section, result.error);
      }
      return result;
    },
    [fetchFn],
  );

  const sum = timetable.subjects.reduce((acc, s) => acc + s.weeklyLoad, 0);
  const difference = sum - TOTAL_SLOTS;

  const teacherName_ = (id: string) => timetable.teachers.find((t) => t.id === id)?.name ?? id;

  const onAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run("subject", "POST", "/api/subjects", { name: subjectName, weeklyLoad: Number(weeklyLoad) });
    if (r.ok) setSubjectName("");
  };

  const onAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await run("teacher", "POST", "/api/teachers", { name: teacherName });
    if (r.ok) setTeacherName("");
  };

  const onAssignTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    await run("assign", "POST", `/api/subjects/${encodeURIComponent(assignSubjectId)}/teacher`, {
      teacherId: assignTeacherId,
    });
  };

  const slotAt = (day: DayOfWeek, period: number) =>
    timetable.slots.find((s) => s.day === day && s.periodNumber === period);

  const onSlotChange = async (day: DayOfWeek, period: number, subjectId: string) => {
    const path = `/api/slots/${day}/${period}`;
    if (subjectId === "") {
      if (slotAt(day, period)) await run("slots", "DELETE", path);
    } else {
      await run("slots", "PUT", path, { subjectId });
    }
  };

  const onGenerate = async () => {
    setGenerateResult(null);
    const r = await run<unknown>("generate", "POST", "/api/timetable/generate");
    if (r.ok) {
      const count = (r.value as { filledCount?: unknown } | null)?.filledCount;
      setGenerateResult(
        typeof count === "number" ? `Generation succeeded: ${count} slot(s) filled.` : "Generation succeeded.",
      );
    }
  };

  const onSave = async () => {
    setSaveStatus(null);
    const r = await run("save", "POST", "/api/timetable/save");
    if (r.ok) setSaveStatus("Timetable saved.");
  };

  const onExport = async () => {
    const r = await request<unknown>("GET", "/api/timetable/export", undefined, fetchFn);
    if (r.ok) {
      setError("export", null);
      setExportText(typeof r.value === "string" ? r.value : JSON.stringify(r.value, null, 2));
    } else {
      setError("export", r.error);
    }
  };

  const onImport = async () => {
    setImportStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(importText);
    } catch {
      // Let the server report malformed JSON with its own error location details.
      parsed = undefined;
    }
    const r =
      parsed === undefined
        ? await run("import", "POST", "/api/timetable/import", importText, true)
        : await run("import", "POST", "/api/timetable/import", parsed);
    if (r.ok) setImportStatus("Timetable imported.");
  };

  return (
    <div>
      <h1>Administrator</h1>
      {loadError && <p role="alert">{loadError}</p>}

      <section aria-label="Daily schedule">
        <h2>Daily Schedule (fixed)</h2>
        <ul>
          {schedule.map((b, i) => (
            <li key={i}>
              {formatTime(b.start)}–{formatTime(b.end)}{" "}
              {b.kind === "PERIOD" ? `Period ${b.periodNumber}` : (b.label ?? "Break")}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Subjects and Teachers">
        <h2>Subjects &amp; Teachers</h2>
        <form onSubmit={onAddSubject} aria-label="Add subject">
          <label>
            Subject name
            <input value={subjectName} onChange={(e) => setSubjectName(e.target.value)} />
          </label>
          <label>
            Weekly load
            <input value={weeklyLoad} onChange={(e) => setWeeklyLoad(e.target.value)} inputMode="numeric" />
          </label>
          <button type="submit">Add subject</button>
          <ErrorText error={errors.subject ?? null} />
        </form>

        <form onSubmit={onAddTeacher} aria-label="Add teacher">
          <label>
            Teacher name
            <input value={teacherName} onChange={(e) => setTeacherName(e.target.value)} />
          </label>
          <button type="submit">Add teacher</button>
          <ErrorText error={errors.teacher ?? null} />
        </form>

        <form onSubmit={onAssignTeacher} aria-label="Assign teacher">
          <label>
            Subject
            <select value={assignSubjectId} onChange={(e) => setAssignSubjectId(e.target.value)}>
              <option value="">Select subject</option>
              {timetable.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Teacher
            <select value={assignTeacherId} onChange={(e) => setAssignTeacherId(e.target.value)}>
              <option value="">Select teacher</option>
              {timetable.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">Assign teacher</button>
          <ErrorText error={errors.assign ?? null} />
        </form>

        <ul aria-label="Subjects">
          {timetable.subjects.map((s) => (
            <li key={s.id}>
              {s.name} — load {s.weeklyLoad} — teacher: {s.teacherId ? teacherName_(s.teacherId) : "none"}
            </li>
          ))}
        </ul>
        <p role="status">
          Weekly load total: {sum} of {TOTAL_SLOTS}. Load-balance difference: {difference > 0 ? `+${difference}` : difference}
          {difference === 0 ? " (balanced)" : ""}
        </p>
      </section>

      <section aria-label="Slot Grid">
        <h2>Slot Grid</h2>
        <table>
          <thead>
            <tr>
              <th>Period</th>
              {DAYS.map((d) => (
                <th key={d}>{DAY_NAMES[d]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {schedule
              .filter((b) => b.kind === "PERIOD")
              .map((b) => (
                <tr key={b.periodNumber}>
                  <th>
                    {b.periodNumber} ({formatTime(b.start)}–{formatTime(b.end)})
                  </th>
                  {DAYS.map((d) => {
                    const slot = slotAt(d, b.periodNumber as number);
                    return (
                      <td key={d}>
                        <select
                          aria-label={`${DAY_NAMES[d]} period ${b.periodNumber}`}
                          value={slot?.subjectId ?? ""}
                          onChange={(e) => onSlotChange(d, b.periodNumber as number, e.target.value)}
                        >
                          <option value="">Unassigned</option>
                          {timetable.subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                        {slot && <div>{teacherName_(slot.teacherId)}</div>}
                      </td>
                    );
                  })}
                </tr>
              ))}
          </tbody>
        </table>
        <ErrorText error={errors.slots ?? null} />
      </section>

      <section aria-label="Generate">
        <h2>Generate</h2>
        <button type="button" onClick={onGenerate}>
          Generate timetable
        </button>
        {generateResult && <p role="status">{generateResult}</p>}
        <ErrorText error={errors.generate ?? null} />
      </section>

      <section aria-label="Save">
        <h2>Save</h2>
        <button type="button" onClick={onSave}>
          Save timetable
        </button>
        {saveStatus && <p role="status">{saveStatus}</p>}
        <ErrorText error={errors.save ?? null} />
      </section>

      <section aria-label="Export and Import">
        <h2>Export / Import</h2>
        <button type="button" onClick={onExport}>
          Export JSON
        </button>
        <textarea aria-label="Exported JSON" readOnly value={exportText} />
        <ErrorText error={errors.export ?? null} />
        <textarea aria-label="Import JSON" value={importText} onChange={(e) => setImportText(e.target.value)} />
        <button type="button" onClick={onImport}>
          Import JSON
        </button>
        {importStatus && <p role="status">{importStatus}</p>}
        <ErrorText error={errors.import ?? null} />
      </section>
    </div>
  );
}

export default AdminApp;
