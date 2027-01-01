# Implementation Plan: Class X Timetable

## Overview

Implementation is in TypeScript, matching the design. The pure domain core goes in `server/src/domain/` first (schedule, subjects, slots, generation, JSON codec), then the SQLite store, the Express API, and finally the React web app. Each step builds on the previous one and ends with wiring. Property tests use fast-check under vitest (minimum 100 runs, tagged `// Feature: class-x-timetable, Property N: ...`).

## Tasks

- [x] 1. Domain foundations
  - [x] 1.1 Create shared domain types, `Result` helper and error types
    - Create `server/src/domain/types.ts` with `DayOfWeek`, `TimeOfDay`, `TimeBlock`, `Subject`, `Teacher`, `SlotAssignment`, `Timetable`
    - Create `server/src/domain/result.ts` with `Result<T, E>` and `ok`/`err` helpers
    - Create `DomainError` (`code`, `message`, `details`) in `server/src/domain/errors.ts`
    - _Requirements: 1.1, 2.1, 3.1_

  - [x] 1.2 Implement the fixed daily schedule
    - Create `server/src/domain/fixedDailySchedule.ts` with `FIXED_DAILY_SCHEDULE` (6 periods, breaks 11:00–11:15, Lunch 12:15–12:45, 14:45–15:00, Period 1 at 09:00, Period 6 15:00–16:00, no gaps or overlaps)
    - Export `getDailySchedule(day?)` returning the same schedule for every day
    - Export an `HH:MM` time formatting helper
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6_

  - [x]* 1.3 Write property test for the fixed daily schedule
    - **Property 1: The fixed daily schedule is well-formed and identical every day**
    - **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**

  - [x]* 1.4 Write unit test for exact schedule clock times
    - Assert Period 1 starts 09:00, break 11:00–11:15, Lunch 12:15–12:45, break 14:45–15:00, Period 6 15:00–16:00
    - _Requirements: 1.2, 1.4_

- [x] 2. Subject and teacher management
  - [x] 2.1 Implement subjects and teachers domain module
    - Create `server/src/domain/subjects.ts` with `addSubject`, `addTeacher`, `assignTeacherToSubject`
    - Enforce name length 1–50 after trimming, case/whitespace-insensitive uniqueness, weekly load whole number 1–30, existence checks, replace previous teacher
    - Return `Result` errors with allowed-range and missing-entity details, leaving inputs unmodified
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x]* 2.2 Write property test for adding a valid subject
    - **Property 2: Adding a valid subject stores it and makes it retrievable**
    - **Validates: Requirements 2.1**

  - [x]* 2.3 Write property test for teacher assignment
    - **Property 3: Teacher assignment replaces the prior teacher and allows one teacher on many subjects**
    - **Validates: Requirements 2.2**

  - [x]* 2.4 Write property test for duplicate subject names
    - **Property 4: Duplicate subject names are always rejected**
    - **Validates: Requirements 2.3**

  - [x]* 2.5 Write property test for invalid weekly load
    - **Property 5: Invalid weekly load is always rejected**
    - **Validates: Requirements 2.4**

  - [x]* 2.6 Write property test for invalid names
    - **Property 6: Invalid subject or teacher name is always rejected**
    - **Validates: Requirements 2.5**

  - [x]* 2.7 Write property test for assignment to nonexistent subject or teacher
    - **Property 7: Teacher assignment to a nonexistent subject or teacher is always rejected**
    - **Validates: Requirements 2.6**

  - [x]* 2.8 Write unit test for the six named subjects
    - Add Tamil, English, Maths, Science, History and Geography and assert all succeed
    - _Requirements: 2.7_

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Slot assignment
  - [x] 4.1 Implement slot assignment domain module
    - Create `server/src/domain/slots.ts` with `assignSlot`, `removeSlot`, `weeklyLoadBalance`
    - `assignSlot` enforces: slot empty (report day/period), subject has teacher, weekly load not reached, no teacher double-booking at day+period, subject at most once per day for manual assignment
    - `weeklyLoadBalance` returns `sum`, `totalSlots` (30), `difference` (sum − 30), `isComplete`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10_

  - [x]* 4.2 Write property test for successful slot assignment
    - **Property 8: Assigning an eligible subject to an empty slot succeeds**
    - **Validates: Requirements 3.1, 3.2**

  - [x]* 4.3 Write property test for occupied slot rejection
    - **Property 9: Assigning to an occupied slot is always rejected**
    - **Validates: Requirements 3.2, 3.3**

  - [x]* 4.4 Write property test for teacher double-booking
    - **Property 10: A teacher cannot be double-booked at the same day and period**
    - **Validates: Requirements 3.4**

  - [x]* 4.5 Write property test for subject without a teacher
    - **Property 11: Assigning a subject with no teacher is always rejected**
    - **Validates: Requirements 3.5**

  - [x]* 4.6 Write property test for weekly load exceeded
    - **Property 12: Assigning beyond a subject's weekly load is always rejected**
    - **Validates: Requirements 3.6**

  - [x]* 4.7 Write property test for same-day manual duplicate
    - **Property 13: Manually assigning a subject twice on the same day is always rejected**
    - **Validates: Requirements 3.10**

  - [x]* 4.8 Write property test for weekly load balance
    - **Property 14: Weekly load balance is computed consistently**
    - **Validates: Requirements 3.7, 3.8**

  - [x]* 4.9 Write property test for slot removal
    - **Property 15: Removing a subject from a slot only affects that slot**
    - **Validates: Requirements 3.9**

- [x] 5. Automatic timetable generation
  - [x] 5.1 Implement the generation module
    - Create `server/src/domain/generation.ts` with `generateTimetable(timetable, { timeBudgetMs = 30000 })`
    - Pre-checks: load sum equals 30 (report signed difference), existing manual assignments violate no teacher-conflict / 2-per-day / weekly-load rule (report rule and conflicting slots)
    - Backtracking search on a scratch copy; keep manual assignments; no teacher double-booking; max 2 per subject per day; exact weekly loads
    - On timeout or no solution, report a single blocking rule (first detected) and leave slots unchanged; on success return the timetable and `filledCount`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8_

  - [x]* 5.2 Write property test for exact weekly loads
    - **Property 16: Generation fills every subject to exactly its weekly load**
    - **Validates: Requirements 4.1**

  - [x]* 5.3 Write property test for manual assignments preserved
    - **Property 17: Generation preserves every manual assignment**
    - **Validates: Requirements 4.2**

  - [x]* 5.4 Write property test for teacher conflicts
    - **Property 18: Generated timetables never double-book a teacher**
    - **Validates: Requirements 4.3**

  - [x]* 5.5 Write property test for the 2-per-day cap
    - **Property 19: Generated timetables cap each subject at 2 occurrences per day**
    - **Validates: Requirements 4.4**

  - [x]* 5.6 Write property test for load sum rejection
    - **Property 20: Generation is rejected when weekly loads do not sum to 30**
    - **Validates: Requirements 4.5**

  - [x]* 5.7 Write property test for invalid manual assignments
    - **Property 21: Generation is rejected when existing manual assignments already violate a constraint**
    - **Validates: Requirements 4.6**

  - [x]* 5.8 Write property test for filled count
    - **Property 22: A successful generation reports exactly the number of slots it filled**
    - **Validates: Requirements 4.8**

  - [x]* 5.9 Write integration test for generation timeout
    - Use an injected short time budget with a hard or unsatisfiable input; assert the search stops, reports one blocking rule and leaves slots unchanged
    - _Requirements: 4.7_

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. JSON export and import
  - [x] 7.1 Implement the JSON codec
    - Create `server/src/domain/jsonCodec.ts` with `exportTimetable` and `importTimetable`
    - Distinguish `MALFORMED_JSON` from `SCHEMA_VIOLATION`; include `details.path` of the first offending element; validate slot `(day, periodNumber)` against the fixed schedule, required fields and types
    - Build a new object and never mutate current state on failure
    - _Requirements: 6.5, 6.6, 6.7, 6.8_

  - [x]* 7.2 Write property test for invalid JSON import
    - **Property 24: Invalid or malformed JSON import is always rejected without side effects**
    - **Validates: Requirements 6.7**

  - [x]* 7.3 Write property test for export/import round trip
    - **Property 25: Export/import round-trips to an equivalent timetable**
    - **Validates: Requirements 6.5, 6.6, 6.8**

- [x] 8. Persistence layer
  - [x] 8.1 Implement the SQLite timetable store
    - Create `server/src/store/timetableStore.ts` using `better-sqlite3` with table `timetable_snapshot(id, saved_at, payload)`
    - `saveTimetable` inserts a new row (never overwrites) and surfaces failures; `loadLatestTimetable` returns the latest row or `null` with a reason (`no saved timetable` vs `corrupt`), reusing `jsonCodec`
    - _Requirements: 6.1, 6.2, 6.3, 6.4_

  - [x]* 8.2 Write integration tests for the store
    - Save/load round trip on a temp-file DB with save under 2 seconds
    - Simulated save failure leaves the previous snapshot loadable
    - Empty DB and corrupted latest row yield an empty timetable and the correct reason
    - Export at 10 subjects, 20 teachers, 60 slots completes within 2 seconds
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 9. HTTP API
  - [x] 9.1 Implement Express routes and wire the server
    - Create `server/src/api/routes.ts` for all endpoints in the design table (`GET /api/timetable`, `GET /api/schedule`, `POST /api/subjects`, `POST /api/subjects/:id/teacher`, `POST /api/teachers`, `PUT`/`DELETE /api/slots/:day/:period`, `POST /api/timetable/generate`, `POST /api/timetable/save`, `GET /api/timetable/export`, `POST /api/timetable/import`)
    - Map `DomainError` to `{ error: { code, message, details } }` with 400 for validation/conflict, 404 for missing ids/timetable, 500 for persistence failure
    - Load the latest timetable on startup; update `server/src/index.ts` to mount the router and export an app factory for testing
    - _Requirements: 1.1, 2.1, 2.2, 2.5, 3.1, 3.9, 4.1, 5.5, 5.6, 6.1, 6.3, 6.4, 6.5, 6.6, 6.7_

  - [x]* 9.2 Write supertest route tests
    - One success and one failure case per route, checking status codes and response shapes
    - _Requirements: 2.1, 3.1, 4.5, 5.5, 6.2, 6.7_

- [x] 10. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Web application
  - [x] 11.1 Implement the API client and display-row builder
    - Create `web/src/api.ts` (typed fetch wrapper distinguishing no-timetable from load-failure) and `web/src/lib/displayRows.ts`
    - `buildDisplayRows` returns, per day, 6 periods and 3 breaks in ascending start time with `HH:MM` times, subject and teacher names, "Break"/"Lunch" labels and "Unassigned" for empty slots
    - _Requirements: 5.1, 5.2, 5.3, 5.4_

  - [x]* 11.2 Write property test for display rows
    - **Property 23: Display rows are ordered and labeled correctly for every slot state**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

  - [x] 11.3 Implement `TimetableView` for Students
    - Create `web/src/TimetableView.tsx` rendering the weekly grid from `buildDisplayRows`
    - Separate states: "no timetable available" and "timetable could not be loaded"; never render partial data
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_

  - [x] 11.4 Implement `AdminApp` for Administrators
    - Create `web/src/AdminApp.tsx` with sections for Subjects & Teachers, Slot Grid, Generate, Save, Export/Import
    - Show the fixed schedule read-only (no editing controls), render returned errors inline, and show the load-balance difference, generation result count and save confirmation or failure
    - _Requirements: 1.5, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.10, 4.5, 4.7, 4.8, 6.1, 6.2, 6.4, 6.7_

  - [x]* 11.5 Write web component tests
    - `TimetableView` "no timetable available" and "could not be loaded" states
    - `AdminApp` forms render returned validation errors inline
    - _Requirements: 5.5, 5.6, 2.3, 2.4, 2.5_

  - [x] 11.6 Wire the web entry point
    - Update `web/src/main.tsx` to render `TimetableView` and `AdminApp` (simple view switch), so no component is orphaned
    - _Requirements: 5.1, 2.1_

- [x] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties; unit and integration tests cover examples, timing and I/O
- Requirement 1 is non-configurable, so there are no configuration-validation tasks

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3", "2.1", "4.1", "7.1", "11.1"] },
    { "id": 3, "tasks": ["1.4", "2.2", "2.8", "4.2", "5.1", "7.2", "8.1"] },
    { "id": 4, "tasks": ["2.3", "4.3", "5.2", "5.9", "7.3", "8.2", "9.1", "11.2", "11.3", "11.4"] },
    { "id": 5, "tasks": ["2.4", "4.4", "5.3", "9.2", "11.5", "11.6"] },
    { "id": 6, "tasks": ["2.5", "4.5", "5.4"] },
    { "id": 7, "tasks": ["2.6", "4.6", "5.5"] },
    { "id": 8, "tasks": ["2.7", "4.7", "5.6"] },
    { "id": 9, "tasks": ["4.8", "5.7"] },
    { "id": 10, "tasks": ["4.9", "5.8"] }
  ]
}
```
