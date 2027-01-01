# Implementation Plan: Calendar

## Overview

The design uses pseudocode, and you asked me to pick a stack. This plan uses TypeScript on Node.js: Express for the HTTP API, SQLite (better-sqlite3) for storage, Luxon for time zones, Vitest for tests, fast-check for property tests, and a React single-page UI built with Vite. Task 1 records this choice. Tasks build bottom-up (models, validation, recurrence, persistence, services, API, UI) and finish by wiring everything together.

## Tasks

- [ ] 1. Set up project structure and shared types
  - [x] 1.1 Initialize the TypeScript project with the chosen stack
    - Stack: TypeScript, Node.js, Express, SQLite (better-sqlite3), Luxon, Vitest, fast-check, React + Vite
    - Create `server/` and `web/` directories, tsconfig, lint and test scripts
    - Record the stack choice in the repository README
    - _Requirements: 10.1_

  - [~] 1.2 Define shared data types
    - Define `Event`, `EventInput`, `RecurrenceRule`, `Occurrence`, `Settings`, `DateRange`, `ViewMode`, `EditScope`
    - Define a field-level error type and typed service errors (validation, not found, storage failure)
    - _Requirements: 3.6, 4.8, 8.1, 9.1, 9.3_

- [ ] 2. Implement event validation
  - [~] 2.1 Implement the Event Validator
    - Validate title (1 to 200 characters after trimming) and description (at most 2000 characters)
    - Validate `endUtc >= startUtc` and whole-day start and end for all-day events
    - Validate recurrence: interval at least 1, not both `endDate` and `count`, `daysOfWeek` only for WEEKLY
    - Return field-level errors keyed by field group (title, description, time, recurrence)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

  - [ ]* 2.2 Write unit tests for the Event Validator
    - Cover boundary lengths (0, 1, 200, 201 for title; 2000, 2001 for description)
    - Cover equal start and end, all-day with partial-day times, and each invalid recurrence combination
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7_

- [ ] 3. Implement the Recurrence Expander
  - [~] 3.1 Implement `expand(event, range)`
    - Generate DAILY, WEEKLY (with `daysOfWeek`), MONTHLY, and YEARLY occurrences using the interval
    - Stop at `count` or `endDate`
    - Skip dates in `exceptions`
    - Clamp MONTHLY (and leap-day YEARLY) occurrences to the last valid day of the month
    - Keep expansion pure and deterministic
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6_

  - [ ]* 3.2 Write property test for recurrence limits
    - **Property 7: Recurrence limits are respected**
    - **Validates: Requirements 7.2, 7.3**

  - [ ]* 3.3 Write property test for deterministic expansion
    - **Property 8: Deterministic expansion**
    - **Validates: Requirements 7.6, 2.5**

  - [ ]* 3.4 Write unit tests for the Recurrence Expander
    - Cover each frequency, intervals above 1, month-end clamping (31st to 30th or 28th), leap day, exceptions, count, and end date
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_

- [ ] 4. Implement persistence
  - [~] 4.1 Create the database schema and Event Repository
    - Create `event` and `settings` tables with indexes on `start_utc` and `end_utc`
    - Implement `save`, `findById`, `findInRange`, and `delete` with parameterized queries
    - `findInRange` returns overlapping single events and recurring events whose series could overlap the range
    - Surface write failures as a storage-failure error
    - _Requirements: 2.6, 10.1, 10.2, 9.3_

  - [ ]* 4.2 Write unit and integration tests for the Event Repository
    - Test save and fetch, range queries, and persistence across reopening the database file
    - Test that write failures do not change stored data
    - _Requirements: 2.6, 10.1, 10.2, 9.3_

  - [~] 4.3 Implement the Settings Service
    - Implement `get` and `update`, defaulting `weekStartsOn` to Monday
    - Persist `timeZone`, `weekStartsOn`, and `defaultView`
    - _Requirements: 8.1, 8.2, 8.3_

  - [ ]* 4.4 Write unit tests for the Settings Service
    - Test defaults, update and return, and persistence
    - _Requirements: 8.1, 8.2, 8.3_

- [~] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Implement the Event Service
  - [~] 6.1 Implement `createEvent`, `getEvent`, and `listEvents`
    - `createEvent` validates through the Event Validator, saves, and returns the saved event
    - `listEvents` loads events with `findInRange`, expands recurring events, and keeps only occurrences that overlap the range
    - Non-recurring events yield one occurrence when overlapping and none otherwise
    - Optional description and location are stored and returned
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.3, 3.6_

  - [ ]* 6.2 Write property test for occurrences overlapping the range
    - **Property 2: Occurrences overlap the requested range**
    - **Validates: Requirements 2.1, 2.2**

  - [ ]* 6.3 Write property test for non-recurring range membership
    - **Property 3: Non-recurring event range membership**
    - **Validates: Requirements 2.3, 2.4**

  - [ ]* 6.4 Write property test for create then fetch round trip
    - **Property 4: Create then fetch round trip**
    - **Validates: Requirements 3.1, 3.3**

  - [ ]* 6.5 Write property test for event time ordering
    - **Property 1: Event time ordering**
    - **Validates: Requirements 10.2, 4.3**

  - [~] 6.6 Implement `updateEvent` with edit scopes
    - Validate the edited input before saving
    - Scope `this`: add the original date to the series exceptions and create a standalone event for the edited occurrence
    - Scope `following`: end the original series before the selected occurrence and create a new series from it with the edits
    - Scope `all`: apply the change to the whole series
    - Return a not-found error for unknown identifiers
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 9.1_

  - [~] 6.7 Implement `deleteEvent` with delete scopes
    - Scope `all`: remove the event
    - Scope `this`: add the date to exceptions
    - Scope `following`: end the series before the selected occurrence
    - Return a not-found error for unknown identifiers
    - _Requirements: 6.1, 6.2, 6.3, 9.1_

  - [ ]* 6.8 Write property test for delete all
    - **Property 5: Delete all removes the series**
    - **Validates: Requirements 6.1**

  - [ ]* 6.9 Write property test for single-occurrence delete isolation
    - **Property 6: Deleting one occurrence is isolated**
    - **Validates: Requirements 6.2**

  - [ ]* 6.10 Write unit tests for edit and delete scopes
    - Cover this, following, and all for both edit and delete, validation on edit, and not-found cases
    - _Requirements: 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 9.1_

- [ ] 7. Implement the Calendar API
  - [~] 7.1 Implement the event and settings endpoints
    - `GET /events?from&to`, `GET /events/{id}`, `POST /events`, `PUT /events/{id}`, `DELETE /events/{id}` with scope
    - `GET /settings` and `PUT /settings`
    - Parse and validate request shape and length-limit input
    - Respond 201 on create
    - _Requirements: 3.2, 8.2_

  - [~] 7.2 Implement error mapping and range checks
    - Validation errors map to 400 with a field-level error list
    - Not found maps to 404 and storage failure maps to 503, with no change applied
    - Reject a range with `from` after `to`, or longer than 62 days, with 400
    - _Requirements: 4.8, 9.1, 9.3, 9.5, 9.6_

  - [ ]* 7.3 Write API integration tests
    - Test create, read, update, delete, and range queries against a test database
    - Test status codes 201, 400 (validation and range), 404, and 503
    - _Requirements: 3.2, 4.8, 9.1, 9.3, 9.5, 9.6_

- [~] 8. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 9. Implement the View State Manager
  - [~] 9.1 Implement view state and visible range
    - `setViewMode`, `goToDate`, `next`, `previous`, `today`, and `visibleRange`
    - Month range covers whole weeks (respecting the week start setting) including leading and trailing days
    - Move by one unit of the current view mode for next and previous
    - Notify listeners when the range changes
    - _Requirements: 1.2, 1.5, 1.6, 8.3_

  - [ ]* 9.2 Write property test for month view completeness
    - **Property 9: Month view completeness**
    - **Validates: Requirements 1.2, 1.3**

  - [ ]* 9.3 Write unit tests for the View State Manager
    - Cover months starting on each weekday, different week-start settings, and navigation in each view mode
    - _Requirements: 1.2, 1.5_

- [ ] 10. Implement the Calendar UI
  - [~] 10.1 Build the month, week, and day views
    - Render each view from occurrences, highlight the current date, and show times in the configured time zone
    - Add previous, next, today, and view-mode controls
    - Load the default view from settings at startup
    - Escape all event text when rendering
    - _Requirements: 1.1, 1.3, 1.4, 1.7, 8.4_

  - [~] 10.2 Build the event form for create, edit, and delete
    - Open in create mode on a date click and in edit mode on an occurrence click, populated with its data
    - Offer edit scope selection for recurring events on save and delete
    - Show field-level errors next to fields and do not save invalid input
    - Keep the form open with the user's input on a 503 response
    - On a 404 response, show a message and reload the visible range
    - Refresh the current view after create, update, and delete
    - _Requirements: 3.4, 3.5, 4.9, 5.1, 5.6, 6.4, 9.2, 9.4_

  - [~] 10.3 Build the settings screen
    - Edit time zone, week start day, and default view
    - _Requirements: 8.1, 8.2_

  - [ ]* 10.4 Write UI tests
    - Test view navigation, today highlight, create, edit, and delete flows, field error display, and 404 and 503 handling
    - _Requirements: 1.1, 1.4, 1.5, 3.4, 3.5, 4.9, 5.1, 5.6, 6.4, 9.2, 9.4_

- [ ] 11. Integration and wiring
  - [~] 11.1 Wire the server and UI together
    - Compose the repository, services, and API in a server entry point that serves the UI
    - Connect the UI to the API client and the View State Manager so range changes trigger fetches
    - _Requirements: 1.6, 3.4, 5.6, 6.4, 8.4, 10.1_

  - [ ]* 11.2 Write end-to-end tests
    - Test creating, editing, and deleting events, including a recurring series, and that events persist after a server restart
    - _Requirements: 3.4, 5.6, 6.4, 10.1_

- [~] 12. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Each task references specific requirements for traceability.
- Property tests use fast-check and validate the properties in the design document.
- Unit tests cover specific examples and edge cases.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["2.1", "3.1", "4.1", "4.3"] },
    { "id": 3, "tasks": ["2.2", "3.2", "3.3", "3.4", "4.2", "4.4", "6.1"] },
    { "id": 4, "tasks": ["6.2", "6.3", "6.4", "6.5", "6.6", "9.1"] },
    { "id": 5, "tasks": ["6.7", "9.2", "9.3"] },
    { "id": 6, "tasks": ["6.8", "6.9", "6.10", "7.1"] },
    { "id": 7, "tasks": ["7.2"] },
    { "id": 8, "tasks": ["7.3", "10.1"] },
    { "id": 9, "tasks": ["10.2"] },
    { "id": 10, "tasks": ["10.3"] },
    { "id": 11, "tasks": ["10.4", "11.1"] },
    { "id": 12, "tasks": ["11.2"] }
  ]
}
```
