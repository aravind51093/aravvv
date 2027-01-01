// Typed API client. Distinguishes "no timetable" from "load failure" (Req 5.5, 5.6).
import type { TimeBlock, Timetable } from "./lib/displayRows";

export type TimetableLoadResult =
  | { status: "ok"; timetable: Timetable }
  | { status: "none"; reason?: string }
  | { status: "error"; message: string };

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export type ApiResult<T> = { ok: true; value: T } | { ok: false; error: ApiErrorBody };

function isTimetable(value: unknown): value is Timetable {
  const v = value as Partial<Timetable> | null;
  return (
    typeof v === "object" &&
    v !== null &&
    Array.isArray(v.subjects) &&
    Array.isArray(v.teachers) &&
    Array.isArray(v.slots)
  );
}

/**
 * Loads the current timetable. Only commits a timetable on a fully successful,
 * fully parsed response; never returns partial data.
 */
export async function fetchTimetable(fetchFn: typeof fetch = fetch): Promise<TimetableLoadResult> {
  let response: Response;
  try {
    response = await fetchFn("/api/timetable");
  } catch {
    return { status: "error", message: "The timetable could not be loaded." };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const failure: TimetableLoadResult = { status: "error", message: "The timetable could not be loaded." };

  if (response.status === 404) {
    const reason = (body as { reason?: unknown } | undefined)?.reason;
    return { status: "none", reason: typeof reason === "string" ? reason : undefined };
  }
  if (!response.ok || body === undefined) return failure;

  // Accept either a bare Timetable or { timetable: Timetable | null, reason? }.
  if (isTimetable(body)) return { status: "ok", timetable: body };
  const wrapped = body as { timetable?: unknown; reason?: unknown };
  if (wrapped && "timetable" in wrapped) {
    if (wrapped.timetable === null) {
      return { status: "none", reason: typeof wrapped.reason === "string" ? wrapped.reason : undefined };
    }
    if (isTimetable(wrapped.timetable)) return { status: "ok", timetable: wrapped.timetable };
  }
  return failure;
}

export async function fetchSchedule(fetchFn: typeof fetch = fetch): Promise<TimeBlock[] | null> {
  try {
    const response = await fetchFn("/api/schedule");
    if (!response.ok) return null;
    const body = (await response.json()) as unknown;
    const blocks = Array.isArray(body) ? body : (body as { schedule?: unknown })?.schedule;
    return Array.isArray(blocks) ? (blocks as TimeBlock[]) : null;
  } catch {
    return null;
  }
}

/** Generic JSON request helper returning `{ok,value}` or the structured server error. */
export async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  fetchFn: typeof fetch = fetch,
  rawText = false,
): Promise<ApiResult<T>> {
  try {
    // rawText: send `body` (a string) as-is with text/plain so the server parses it itself.
    const response = await fetchFn(path, {
      method,
      headers:
        body === undefined ? undefined : { "Content-Type": rawText ? "text/plain" : "application/json" },
      body: body === undefined ? undefined : rawText ? String(body) : JSON.stringify(body),
    });
    const json = (await response.json().catch(() => undefined)) as unknown;
    if (response.ok) return { ok: true, value: json as T };
    const err = (json as { error?: ApiErrorBody } | undefined)?.error;
    return {
      ok: false,
      error: err ?? { code: "REQUEST_FAILED", message: `Request failed with status ${response.status}.` },
    };
  } catch {
    return { ok: false, error: { code: "NETWORK_ERROR", message: "Could not reach the server." } };
  }
}
