// Read-only weekly timetable for Students (Req 5.1-5.6).
import { useEffect, useState } from "react";
import { fetchSchedule, fetchTimetable } from "./api";
import { buildDisplayRows, type DayDisplay } from "./lib/displayRows";

type ViewState =
  | { status: "loading" }
  | { status: "ok"; days: DayDisplay[] }
  | { status: "none" }
  | { status: "error"; message: string };

export interface TimetableViewProps {
  fetchFn?: typeof fetch;
}

export function TimetableView({ fetchFn }: TimetableViewProps) {
  const [state, setState] = useState<ViewState>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [result, schedule] = await Promise.all([fetchTimetable(fetchFn), fetchSchedule(fetchFn)]);
        if (cancelled) return;
        if (result.status === "ok") {
          // Commit only after a full, successful load and successful row build.
          const days = buildDisplayRows(result.timetable, schedule ?? undefined);
          setState({ status: "ok", days });
        } else if (result.status === "none") {
          setState({ status: "none" });
        } else {
          setState({ status: "error", message: result.message });
        }
      } catch {
        if (!cancelled) setState({ status: "error", message: "The timetable could not be loaded." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchFn]);

  if (state.status === "loading") return <p role="status">Loading timetable…</p>;
  if (state.status === "none") return <p role="status">No timetable is available.</p>;
  if (state.status === "error") return <p role="alert">{state.message}</p>;

  return (
    <div>
      <h2>Class X Timetable</h2>
      {state.days.map((day) => (
        <section key={day.day} aria-label={day.dayName}>
          <h3>{day.dayName}</h3>
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Period</th>
                <th>Subject</th>
                <th>Teacher</th>
              </tr>
            </thead>
            <tbody>
              {day.rows.map((row, i) =>
                row.kind === "BREAK" ? (
                  <tr key={i} className="break">
                    <td>
                      {row.startTime}–{row.endTime}
                    </td>
                    <td colSpan={3}>{row.label}</td>
                  </tr>
                ) : (
                  <tr key={i} className={row.assigned ? "period" : "period unassigned"}>
                    <td>
                      {row.startTime}–{row.endTime}
                    </td>
                    <td>{row.periodNumber}</td>
                    <td>{row.subjectName}</td>
                    <td>{row.teacherName ?? ""}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}

export default TimetableView;
