# Design Document

## Overview

The Class X Timetable feature provides a system for administrators to configure a school day structure, manage subjects and teachers, assign subjects to slots (manually or via automatic generation), persist the timetable, and export/import it as JSON. Students can view the resulting weekly timetable.

The feature is built as:
- **`server/`** — an Express HTTP API backed by SQLite (via `better-sqlite3`) that owns all timetable domain logic, validation, persistence, generation, and JSON export/import. All domain logic is implemented as pure, testable functions operating on plain data structures; persistence and HTTP concerns are a thin layer around that core.
- **`web/`** — a React (Vite) single-page app that lets the Administrator configure the timetable and lets Students view it, communicating with the server over the HTTP API.

This split keeps the core timetable rules (school day structure, validation, conflict detection, generation, round-trip JSON) as pure functions in `server/src/domain/`, which is what property-based tests target. The HTTP layer, SQLite persistence, and React UI are tested with example-based/unit and integration tests.

## Architecture

```mermaid
graph TB
    subgraph web["web (React SPA)"]
        AdminUI["Administrator UI<br/>(day structure, subjects,<br/>teachers, slots, generate, export)"]
        StudentUI["Student Timetable View"]
    end

    subgraph server["server (Express API)"]
        API["HTTP API Layer<br/>(routes, request validation)"]
        Domain["Domain Core (pure functions)<br/>fixedDailySchedule, subjects, teachers,<br/>slots, generation, jsonCodec"]
        Store["Persistence Layer<br/>(SQLite via better-sqlite3)"]
    end

    AdminUI -->|REST/JSON| API
    StudentUI -->|REST/JSON| API
    API --> Domain
    Domain --> Store
    Store --> DB[("SQLite file")]
```

### Layering within `server/`

- **`domain/`** — pure functions and types: no I/O, no framework dependencies. Includes school day calculation, subject/teacher validation, slot assignment rules, weekly-load bookkeeping, automatic generation (backtracking search with a time budget), and JSON encode/decode + validation.
- **`store/`** — a repository that loads/saves a single `Timetable` aggregate to SQLite, translating between domain objects and rows/JSON blobs. This is the only layer that touches `better-sqlite3`.
- **`api/`** — Express routes that parse HTTP requests, call domain functions, call the store, and map domain errors to HTTP responses (400 for validation/conflict errors, 500 for persistence failures, 404 for missing timetable).

This separation lets the domain core be tested with property-based tests in isolation (no database, no HTTP), while the store and API get focused unit/integration tests.

## Components and Interfaces

### Domain Types (`server/src/domain/types.ts`)

```typescript
export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI";

export interface TimeOfDay { hour: number; minute: number; } // 24h, 00:00–23:59

export interface TimeBlock {
  kind: "PERIOD" | "BREAK";
  periodNumber?: number;     // 1–6, present when kind === "PERIOD"
  label?: "Break" | "Lunch"; // present when kind === "BREAK"
  start: TimeOfDay;
  end: TimeOfDay;
}
```

The school day is **not administrator-configurable** (Req 1.5): there is no `SchoolDayConfig` input type. Instead, `domain/fixedDailySchedule.ts` exports a single constant, `FIXED_DAILY_SCHEDULE: TimeBlock[]`, hard-coded to the 6 periods and 3 breaks described in Requirement 1 (Period 1 09:00–10:00... through the 11:00–11:15 break, the 12:15–12:45 Lunch, the 14:45–15:00 break, Period 6 15:00–16:00 — exact intermediate period boundaries are derived once by evenly dividing the teaching time between fixed break anchors). This same constant is used for every `DayOfWeek`, every `School_Day`, and is returned unchanged by `getDailySchedule()`.

export interface Subject {
  id: string;
  name: string;              // 1–50 chars, trimmed
  weeklyLoad: number;        // whole number 1–30
  teacherId: string | null;  // null until assigned
}

export interface Teacher {
  id: string;
  name: string;              // 1–50 chars, trimmed
}

export interface SlotAssignment {
  day: DayOfWeek;
  periodNumber: number;      // 1–6
  subjectId: string;
  teacherId: string;
}

export interface Timetable {
  subjects: Subject[];
  teachers: Teacher[];
  slots: SlotAssignment[];   // sparse: only occupied slots are present
}
```

### Domain Modules

- **`domain/fixedDailySchedule.ts`**
  - `FIXED_DAILY_SCHEDULE: TimeBlock[]` — the constant 6-period/3-break schedule described above (Req 1.1–1.4, 1.6).
  - `getDailySchedule(): TimeBlock[]` — returns the fixed schedule (same value for every day, Req 1.6); exists as a function (rather than exposing the constant directly) so call sites are agnostic to the fact that the schedule is currently non-configurable, and so the "no gaps/overlaps, chronological order, breaks between periods" shape can be asserted once against this single source of truth.

- **`domain/subjects.ts`**
  - `addSubject(subjects: Subject[], name: string, weeklyLoad: number): Result<Subject[], SubjectError>` — enforces name length/emptiness (2.5), uniqueness case/whitespace-insensitive (2.3), weekly load range (2.4).
  - `assignTeacherToSubject(subjects, teachers, subjectId, teacherId): Result<Subject[], AssignmentError>` — enforces existence of both (2.6); replaces any previous teacher (2.2).

- **`domain/slots.ts`**
  - `assignSlot(timetable, day, periodNumber, subjectId): Result<Timetable, SlotError>` — enforces: slot empty (3.3), subject has a teacher (3.5), weekly load not exceeded (3.6), no teacher double-booked at that day+period across all subjects (3.4), and the subject does not already occupy another slot on the same day via manual assignment (3.10, max 1/day manually — stricter than generation's 2/day cap). On success recomputes load-balance summary (3.7, 3.8).
  - `removeSlot(timetable, day, periodNumber): Timetable` — clears a slot (3.9), unaffected slots untouched.
  - `weeklyLoadBalance(timetable): { sum: number; totalSlots: 30; difference: number; isComplete: boolean }` — (3.7, 3.8).

- **`domain/generation.ts`**
  - `generateTimetable(timetable): Result<Timetable, GenerationError>` — backtracking search that fills empty slots so every subject reaches its weekly load exactly (4.1), keeps manual assignments fixed (4.2), avoids teacher double-booking (4.3), caps a subject at 2 occurrences per day (4.4). Pre-checks: load sum must equal 30 (4.5), existing manual assignments must not already violate 4.3/4.4/weekly load (4.6). Bounded by a wall-clock time budget of 30 seconds (4.7); on timeout/no-solution, reports which constraint blocks progress and leaves slots unchanged. Returns count of newly filled slots on success (4.8).

- **`domain/jsonCodec.ts`**
  - `exportTimetable(timetable): string` — serializes to the JSON shape in Data Models (6.5).
  - `importTimetable(json: string): Result<Timetable, ImportError>` — parses and validates JSON syntax and school-day-structure conformance, reporting the first offending element's location (6.6, 6.7). Guarantees the round-trip property (6.8) together with `exportTimetable`.

- **`domain/result.ts`** — shared `Result<T, E> = { ok: true; value: T } | { ok: false; error: E }` helper used across all domain modules so validation failures are values, not exceptions, and "leave data unchanged" (a recurring requirement) is trivially satisfied by returning the error without mutating input.

### Persistence Layer (`server/src/store/timetableStore.ts`)

- SQLite table `timetable_snapshot(id INTEGER PRIMARY KEY, saved_at TEXT, payload TEXT)` storing the full `Timetable` as a JSON payload (reuses `jsonCodec`), plus a secondary read of the most recent row by `saved_at`.
- `saveTimetable(db, timetable): Promise<void>` — Req 6.1, 6.2 (wraps write in try/catch, surfaces failure without touching the prior row — insert-then-commit, never overwrite-in-place, so a failed save cannot corrupt the previous snapshot).
- `loadLatestTimetable(db): Promise<Timetable | null>` — Req 6.3, 6.4 (returns `null` if no row or row fails to parse/validate).

### HTTP API (`server/src/api/routes.ts`)

REST resource `/api/timetable` plus sub-resources, returning JSON; all mutating endpoints return the updated timetable or a structured error `{ error: { code, message, details } }`:

| Method & Path | Purpose | Requirements |
|---|---|---|
| `GET /api/timetable` | Load current timetable for viewing | 5.1–5.6, 6.3, 6.4 |
| `GET /api/schedule` | Return the fixed daily schedule (read-only, same for every day) | 1.1–1.6 |
| `POST /api/subjects` | Add subject | 2.1, 2.3–2.5 |
| `POST /api/subjects/:id/teacher` | Assign teacher to subject | 2.2, 2.6 |
| `POST /api/teachers` | Add teacher | 2.5 |
| `PUT /api/slots/:day/:period` | Assign subject to slot | 3.1, 3.3–3.6 |
| `DELETE /api/slots/:day/:period` | Remove subject from slot | 3.9 |
| `POST /api/timetable/generate` | Trigger auto-generation | 4.1–4.8 |
| `POST /api/timetable/save` | Persist timetable | 6.1, 6.2 |
| `GET /api/timetable/export` | Export JSON | 6.5 |
| `POST /api/timetable/import` | Import JSON | 6.6, 6.7 |

The API layer performs no domain logic itself — it decodes the request, calls the relevant domain function(s), persists via the store when the operation is save-triggering, and serializes the `Result` to an HTTP response.

### Web Components (`web/src/`)

- `AdminApp` — sections for Subjects & Teachers, Slot Grid, Generate, Export/Import — each a thin form over the corresponding API endpoint, rendering returned errors inline. The daily schedule is displayed read-only (fetched from `GET /api/schedule`) with no editing controls, since Req 1.5 makes it non-configurable.
- `TimetableView` — read-only grid for Students (Req 5.1–5.6), rendering periods/breaks in chronological order with "Unassigned"/"Break" labels, and the three distinct empty/error/no-timetable states.

Since the web layer is UI rendering over a REST API with no independent transformation logic, it is covered by example-based/unit and integration tests rather than property-based tests (see Testing Strategy).

## Data Models

### JSON Export Shape (Req 6.5, 6.8)

```json
{
  "subjects": [
    { "id": "subj-1", "name": "Mathematics", "weeklyLoad": 6, "teacherId": "teach-1" }
  ],
  "teachers": [
    { "id": "teach-1", "name": "Ms. Rao" }
  ],
  "slots": [
    { "day": "MON", "periodNumber": 1, "subjectId": "subj-1", "teacherId": "teach-1" }
  ]
}
```

This is the canonical in-memory `Timetable` shape (see Domain Types) serialized directly; `exportTimetable`/`importTimetable` form an encode/decode pair over this shape. The school day structure is not part of the exported/imported payload since it is fixed and identical for every timetable (Req 1.5); import validation (6.7) checks the imported `slots` only reference valid `(day, periodNumber)` coordinates against `FIXED_DAILY_SCHEDULE`, which stands in for the "school day structure" conformance check described in Req 6.7. `slots` is sparse — only occupied slots are listed, consistent with "WHILE a Slot is empty" (5.4) and "removes a Subject from a Slot... mark that Slot as empty" (3.9) being modeled as absence rather than a null placeholder.

### SQLite Schema

```sql
CREATE TABLE IF NOT EXISTS timetable_snapshot (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  saved_at TEXT NOT NULL,   -- ISO 8601
  payload TEXT NOT NULL     -- JSON (same shape as export)
);
```

Only the row with the latest `saved_at` is read on load (Req 6.3); every save inserts a new row (never mutates a prior row), so a failed write leaves the previously saved row intact (Req 6.2).

### Validation/Error Types

```typescript
export interface DomainError {
  code: string;        // e.g. "BREAK_PLACEMENT_INVALID", "DUPLICATE_SUBJECT_NAME"
  message: string;      // human-readable, includes the invalid value and accepted range/format where applicable
  details?: Record<string, unknown>; // e.g. { day, periodNumber, teacherName }
}
```

Each domain error code maps 1:1 to one of the "IF ... THEN ... SHALL reject ... report ..." acceptance criteria, so the error path for each requirement is independently identifiable and testable.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system—essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The properties below were derived from the acceptance-criteria prework analysis, then consolidated to remove redundancy: the "exactly 6 periods / exactly 3 breaks / breaks between periods / no gaps or overlaps / fixed clock times / identical every day" criteria (1.1–1.6) all examine the same constant `FIXED_DAILY_SCHEDULE` value and are merged into a single schedule-shape property (Property 1); since the schedule is now a fixed constant rather than a user-supplied, validated configuration, there is no "invalid configuration" rejection property for Requirement 1 (that error-handling need was removed along with the configurability). The slot "at most one subject" invariant (3.2) is folded into the assign-success and assign-to-occupied properties (Properties 8, 9). The new max-1-per-day manual rule (3.10) is kept as its own property (Property 13) since it is a distinct constraint from both the occupied-slot check (3.3) and generation's 2-per-day cap (4.4). The weekly-load comparison during assign/remove (3.7) is folded into the load-balance property (Property 14), since it describes the same computed summary. The generation success properties (4.1–4.4, 4.8) remain distinct because each is an independent invariant of the search output. The JSON "parses into an object" criterion (6.6) and the "export contains all data" criterion (6.5, content portion) are both subsumed by the explicit round-trip property (Property 25, Req 6.8).

### Property 1: The fixed daily schedule is well-formed and identical every day

For any `DayOfWeek`, `getDailySchedule()` SHALL return exactly 6 `PERIOD` blocks and exactly 3 `BREAK` blocks (11:00–11:15, 12:15–12:45 labeled "Lunch", and 14:45–15:00) in chronological order, with each break preceded by at least one period and followed by at least one period, Period 1 starting at 09:00 and Period 6 ending at 16:00, each block's start time equal to the previous block's end time (no gaps, no overlaps), and the returned schedule identical regardless of which `DayOfWeek` was requested.

**Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**

### Property 2: Adding a valid subject stores it and makes it retrievable

For any subject name (1–50 characters after trimming) that does not duplicate an existing subject name case/whitespace-insensitively, and any whole-number weekly load from 1–30, `addSubject` SHALL add exactly one subject with that trimmed name and load to the subject list, leaving all previously stored subjects unchanged.

**Validates: Requirements 2.1**

### Property 3: Teacher assignment replaces the prior teacher and allows one teacher on many subjects

For any existing subject and any sequence of assignments of existing teachers to it, after each `assignTeacherToSubject` call the subject's teacher SHALL equal the most recently assigned teacher (replacing any previous one), and assigning the same teacher to multiple distinct existing subjects SHALL succeed for each of them.

**Validates: Requirements 2.2**

### Property 4: Duplicate subject names are always rejected

For any existing subject name and any variant of it that differs only by letter case and/or leading/trailing whitespace, `addSubject` SHALL reject the addition, report the duplicate, and leave the stored subjects unchanged.

**Validates: Requirements 2.3**

### Property 5: Invalid weekly load is always rejected

For any value that is not a whole number from 1 to 30, `addSubject` SHALL reject the value, report the allowed range of 1–30, and leave the stored subjects unchanged.

**Validates: Requirements 2.4**

### Property 6: Invalid subject or teacher name is always rejected

For any string that is empty, consists only of whitespace, or exceeds 50 characters, `addSubject` and `addTeacher` SHALL reject the entry, report the allowed length of 1–50 characters, and leave the stored data unchanged.

**Validates: Requirements 2.5**

### Property 7: Teacher assignment to a nonexistent subject or teacher is always rejected

For any subject/teacher id pair where the subject id, the teacher id, or both do not exist in the current data, `assignTeacherToSubject` SHALL reject the assignment, report which id does not exist, and leave existing assignments unchanged.

**Validates: Requirements 2.6**

### Property 8: Assigning an eligible subject to an empty slot succeeds

For any timetable, any empty slot, and any subject that has an assigned teacher, has not yet reached its weekly load, does not already occupy another slot on the same day, and whose teacher is not already assigned to that same day/period, `assignSlot` SHALL record that subject and its teacher in the slot, and all other slots SHALL remain unchanged.

**Validates: Requirements 3.1, 3.2**

### Property 9: Assigning to an occupied slot is always rejected

For any timetable and any slot that already holds a subject, attempting to assign a different subject to that slot SHALL be rejected, SHALL report the conflicting slot's day and period number, and SHALL leave the slot's existing content unchanged.

**Validates: Requirements 3.2, 3.3**

### Property 10: A teacher cannot be double-booked at the same day and period

For any timetable and any attempt to assign a subject to slot (day, period) whose teacher already teaches a different slot at that same (day, period), `assignSlot` SHALL reject the assignment, report the teacher conflict with the teacher's name and the day/period, and leave all existing slot assignments unchanged.

**Validates: Requirements 3.4**

### Property 11: Assigning a subject with no teacher is always rejected

For any timetable and any subject with no assigned teacher, attempting to assign that subject to any empty slot SHALL be rejected, SHALL report that the subject has no teacher, and SHALL leave the slot unchanged.

**Validates: Requirements 3.5**

### Property 12: Assigning beyond a subject's weekly load is always rejected

For any subject whose number of currently occupied slots equals its weekly load, attempting to assign it to one more slot SHALL be rejected, SHALL report that the weekly load is already reached, and SHALL leave the slot unchanged.

**Validates: Requirements 3.6**

### Property 13: Manually assigning a subject twice on the same day is always rejected

For any timetable and any subject that already occupies a slot on a given School_Day via manual assignment, attempting to manually assign that same subject to a different, empty slot on the same School_Day SHALL be rejected, SHALL report that the subject is already scheduled that day, and SHALL leave the slot unchanged.

**Validates: Requirements 3.10**

### Property 14: Weekly load balance is computed consistently

For any set of subjects with any weekly loads, `weeklyLoadBalance` SHALL report `sum` equal to the total of all weekly loads, `difference` equal to `sum - 30`, and `isComplete` equal to `true` if and only if `difference === 0`; this value SHALL be recomputed identically after every slot assignment or removal.

**Validates: Requirements 3.7, 3.8**

### Property 15: Removing a subject from a slot only affects that slot

For any timetable with one or more occupied slots, removing the subject from any one occupied slot SHALL leave that slot empty and SHALL leave every other slot's assignment unchanged.

**Validates: Requirements 3.9**

### Property 16: Generation fills every subject to exactly its weekly load

For any timetable whose weekly loads sum to 30 and whose existing manual assignments violate none of the generation constraints, `generateTimetable` SHALL produce a result in which every subject occupies exactly as many slots as its weekly load, counting both manual and generated assignments.

**Validates: Requirements 4.1**

### Property 17: Generation preserves every manual assignment

For any timetable with existing manual slot assignments that satisfy the generation preconditions, `generateTimetable` SHALL leave every pre-existing manual assignment's day, period, subject and teacher unchanged in the result.

**Validates: Requirements 4.2**

### Property 18: Generated timetables never double-book a teacher

For any timetable satisfying the generation preconditions, in the result produced by `generateTimetable`, no teacher SHALL be assigned to two different slots sharing the same day and period.

**Validates: Requirements 4.3**

### Property 19: Generated timetables cap each subject at 2 occurrences per day

For any timetable satisfying the generation preconditions, in the result produced by `generateTimetable`, every subject SHALL occupy at most 2 slots on any single school day.

**Validates: Requirements 4.4**

### Property 20: Generation is rejected when weekly loads do not sum to 30

For any timetable whose subjects' weekly loads sum to a value other than 30, `generateTimetable` SHALL reject the request, report the signed difference from 30, and leave all slots unchanged.

**Validates: Requirements 4.5**

### Property 21: Generation is rejected when existing manual assignments already violate a constraint

For any timetable whose existing manual assignments already violate the teacher-conflict rule, the 2-per-day subject cap, or a subject's weekly load, `generateTimetable` SHALL reject the request, report the violated rule and the conflicting slots, and leave all slots unchanged.

**Validates: Requirements 4.6**

### Property 22: A successful generation reports exactly the number of slots it filled

For any timetable satisfying the generation preconditions, the `filledCount` reported by a successful `generateTimetable` call SHALL equal the number of slots that were empty before generation and occupied after generation.

**Validates: Requirements 4.8**

### Property 23: Display rows are ordered and labeled correctly for every slot state

For any valid timetable, the function that prepares per-day display rows SHALL list all 6 periods and the 3 breaks for each of the 5 days in ascending start-time order with each break positioned between two periods; SHALL show the correctly formatted `HH:MM` start and end time, subject name and teacher name for every occupied period; SHALL show the correctly formatted `HH:MM` start and end time with the label "Break" (or "Lunch" for the midday break) for each break; and SHALL show the correctly formatted `HH:MM` start and end time with the label "Unassigned" in place of subject and teacher name for every empty slot.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 24: Invalid or malformed JSON import is always rejected without side effects

For any string that is not syntactically valid JSON, or any syntactically valid JSON that violates the school day structure (e.g. a slot referencing a day/period not in the fixed schedule, missing required fields, wrong field types), `importTimetable` SHALL reject the input, report whether the failure is malformed JSON or a structure violation along with the location of the first offending element, and the currently loaded timetable SHALL remain unchanged.

**Validates: Requirements 6.7**

### Property 25: Export/import round-trips to an equivalent timetable

For any valid `Timetable`, parsing the result of exporting it and exporting that parsed result again SHALL produce JSON equivalent to exporting the original directly — i.e. `exportTimetable(importTimetable(exportTimetable(t)))` SHALL equal `exportTimetable(t)` — meaning the subjects, teachers and slot assignments are identical.

**Validates: Requirements 6.5, 6.6, 6.8**

## Error Handling

- **Validation and conflict errors (domain layer)**: every domain function that can fail returns `Result<T, DomainError>` rather than throwing. This makes "leave data unchanged" trivially correct — the caller simply discards the error branch and keeps the prior state, and it allows the API layer to map `DomainError.code` to the right HTTP status deterministically (all validation/conflict errors → `400`, not-found ids → `404`).
- **Generation timeout (Req 4.7)**: `generateTimetable` accepts an injectable time budget (default 30 000 ms) so tests can exercise the timeout path quickly. On expiry it stops the search, inspects the best partial assignment to identify which constraint (weekly load, teacher conflict, or 2-per-day cap) is blocking further progress, and returns an error describing that rule — the timetable's slots are left untouched because the search always operates on a scratch copy and only the final success path replaces the stored slots.
- **Persistence failures (Req 6.1, 6.2)**: `saveTimetable` always inserts a new row rather than updating in place; if the insert throws (disk full, lock, etc.), the store surfaces the error to the API layer, which responds with a save-failed error, and the previously saved row is untouched by construction.
- **Load failures / missing data (Req 6.3, 6.4)**: `loadLatestTimetable` returns `null` both when no row exists and when the most recent row fails to parse/validate (treated the same way: start empty, but the API response includes a `reason` field distinguishing "no saved timetable" from "saved timetable was corrupt") so the web layer can show an accurate message.
- **Import failures (Req 6.7)**: JSON parsing and schema validation are two distinct failure modes reported with different `code`s (`MALFORMED_JSON` vs `SCHEMA_VIOLATION`), both including a `details.path` pointing at the first offending element (JSON pointer-style path such as `/subjects/2/weeklyLoad`); on any import failure the currently loaded in-memory/stored timetable is left untouched because import always builds a new object and only replaces current state after full validation succeeds.
- **Student viewing failures (Req 5.5, 5.6)**: the web layer distinguishes "no timetable available" (server returned an explicit empty/absent state) from "timetable could not be loaded" (network/server error) as two separate UI states, never rendering partial data in either case — the fetch handler only commits a timetable to component state after a fully successful, fully parsed response.

## Testing Strategy

**Dual testing approach**: property-based tests validate the universal correctness properties listed above across randomized inputs; unit and integration tests cover specific examples, edge cases, HTTP wiring, and persistence behavior that either aren't universal properties or involve real I/O.

### Property-Based Tests

- Library: **fast-check**, already available as a dev dependency in both `server/` and `web/` (`package.json`), run under **vitest**.
- Location: colocated with the domain modules, e.g. `server/src/domain/fixedDailySchedule.test.ts`, `server/src/domain/subjects.test.ts`, `server/src/domain/slots.test.ts`, `server/src/domain/generation.test.ts`, `server/src/domain/jsonCodec.test.ts`.
- Each of the 25 properties in **Correctness Properties** is implemented as a single `fc.assert(fc.property(...))` test configured for a minimum of **100 runs** (`{ numRuns: 100 }`).
- Each test is tagged with a comment immediately above it in the required format, e.g.:
  ```typescript
  // Feature: class-x-timetable, Property 1: The fixed daily schedule is well-formed and identical every day
  it("produces exactly 6 periods and 3 breaks with no gaps or overlaps, for any day", () => {
    fc.assert(
      fc.property(dayOfWeekArbitrary(), (day) => {
        const schedule = getDailySchedule(day);
        // ...assertions...
      }),
      { numRuns: 100 },
    );
  });
  ```
- Custom arbitraries are built once per domain module (e.g. `dayOfWeekArbitrary`, `subjectArbitrary`, `timetableWithValidLoadsArbitrary`, `timetableSatisfyingGenerationPreconditionsArbitrary`) and reused across properties that share an input shape, to keep generators consistent with the domain types and avoid duplicating constraint logic.
- Generation properties (16–22) use a smaller search space per run (fewer subjects/teachers, e.g. 2–6 subjects whose loads sum to exactly 30) so that 100 iterations of a backtracking search stay fast; the 30-second timeout path (Req 4.7) is deliberately excluded from the property tests and covered by a few integration tests with an injected short time budget instead.

### Unit Tests

Focused on specific examples, edge cases, and integration points, kept intentionally small relative to the property suite:

- Seed-data check that the six named subjects (Tamil, English, Maths, Science, History, Geography) can be added successfully (Req 2.7).
- `getDailySchedule` example test asserting the exact clock times from Requirement 1 (Period 1 09:00 start, 11:00–11:15 break, 12:15–12:45 Lunch, 14:45–15:00 break, Period 6 ending 16:00) for a representative day.
- HTTP route tests (via `supertest`, already a server dev dependency) for each endpoint in the **Components and Interfaces** table, verifying status codes and response shapes for one success and one failure case per route.
- Web component tests (`@testing-library/react`, already a web dev dependency) for `TimetableView`'s "no timetable available" state (Req 5.5) and "could not be loaded" error state (Req 5.6), and for `AdminApp` forms rendering returned validation errors inline.

### Integration Tests

Exercise real (or temp-file/in-memory) SQLite and the full request/response cycle, since these depend on I/O timing and infrastructure rather than input-varying domain logic:

- Save then load round-trip against a temp-file SQLite database, asserting the loaded timetable equals the saved one and the save completes within 2 seconds (Req 6.1).
- Simulated save failure (mocked write throwing) asserting the previous snapshot remains loadable afterward (Req 6.2).
- Startup load behavior with an empty database and with a corrupted latest row, asserting the correct "no timetable" vs "load failed" message and an empty-timetable fallback (Req 6.3, 6.4).
- Export at the stated scale (10 subjects, 20 teachers, 60 slots) asserting completion within 2 seconds (Req 6.5 timing portion).
- Generation timeout path using an injected short time budget against a deliberately hard/unsatisfiable input, asserting the search stops and reports the blocking rule rather than hanging (Req 4.7).
