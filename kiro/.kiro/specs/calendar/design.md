# Design Document: Calendar

## Overview

The Calendar feature lets a single user view and manage time-based events. The user can browse month, week, and day views, and can create, edit, and delete events, including recurring events and all-day events. Events persist between sessions.

The request was brief, so this design makes the assumptions listed below. They should be confirmed during requirements review.

### Assumptions

- Single-user application. There is no sharing, invitations, or multi-user access control.
- A web front end (browser UI) with a small backend API and a relational data store. No language or framework was specified, so interfaces are written in pseudocode.
- Events have a title, start and end time, an optional description and location, and an all-day flag.
- Recurrence is limited to daily, weekly, monthly, and yearly rules with an optional end date or occurrence count.
- Times are stored in UTC and displayed in the user's configured time zone.
- Reminders, external calendar sync (iCal/Google), and attachments are out of scope.
- The week starts on Monday by default, and the user can change it in settings.

## Architecture

```mermaid
graph TD
    UI[Calendar UI] --> VM[View State Manager]
    UI --> EF[Event Form]
    VM --> API[Calendar API]
    EF --> API
    API --> ES[Event Service]
    ES --> RE[Recurrence Expander]
    ES --> VAL[Event Validator]
    ES --> REPO[Event Repository]
    REPO --> DB[(Database)]
    API --> SS[Settings Service]
    SS --> DB
```

### Main flows

```mermaid
sequenceDiagram
    participant U as User
    participant UI as Calendar UI
    participant API as Calendar API
    participant ES as Event Service
    participant R as Recurrence Expander
    participant DB as Repository

    U->>UI: Open month view
    UI->>API: GET /events?from=&to=
    API->>ES: listEvents(range)
    ES->>DB: findInRange(range)
    DB-->>ES: stored events
    ES->>R: expand(recurring events, range)
    R-->>ES: occurrences
    ES-->>API: occurrences
    API-->>UI: occurrences
    UI-->>U: Render grid

    U->>UI: Submit new event
    UI->>API: POST /events
    API->>ES: createEvent(input)
    ES->>ES: validate(input)
    ES->>DB: save(event)
    DB-->>ES: saved event
    ES-->>API: event
    API-->>UI: 201 Created
    UI-->>U: Event appears in view
```

## Components and Interfaces

### Component 1: Calendar UI

**Purpose**: Renders views and handles user interaction.

**Interface**:
```pascal
INTERFACE CalendarUI
  renderMonth(year, month, occurrences)
  renderWeek(weekStartDate, occurrences)
  renderDay(date, occurrences)
  openEventForm(mode, eventOrDate)
  showError(message)
END INTERFACE
```

**Responsibilities**:
- Show month, week, and day views with a "today" highlight
- Navigate previous, next, and today
- Open the event form on date click or event click
- Show events in the user's time zone

### Component 2: View State Manager

**Purpose**: Holds the current view mode and visible date, and derives the date range to fetch.

**Interface**:
```pascal
INTERFACE ViewStateManager
  setViewMode(mode: ViewMode)
  goToDate(date: Date)
  next()
  previous()
  today()
  visibleRange(): DateRange
END INTERFACE
```

**Responsibilities**:
- Compute the visible range (a month view includes leading and trailing days of adjacent months)
- Trigger a reload when the range changes

### Component 3: Calendar API

**Purpose**: HTTP boundary between the UI and services.

**Interface**:
```pascal
INTERFACE CalendarAPI
  GET    /events?from&to        RETURNS List<Occurrence>
  GET    /events/{id}           RETURNS Event
  POST   /events                BODY EventInput   RETURNS Event
  PUT    /events/{id}           BODY EventInput   RETURNS Event
  DELETE /events/{id}           SCOPE: this | following | all
  GET    /settings              RETURNS Settings
  PUT    /settings              BODY Settings     RETURNS Settings
END INTERFACE
```

**Responsibilities**:
- Parse and validate request shape
- Map service errors to HTTP status codes

### Component 4: Event Service

**Purpose**: Business logic for events.

**Interface**:
```pascal
INTERFACE EventService
  listEvents(range: DateRange): List<Occurrence>
  getEvent(id): Event
  createEvent(input: EventInput): Event
  updateEvent(id, input: EventInput, scope: EditScope): Event
  deleteEvent(id, scope: EditScope)
END INTERFACE
```

**Responsibilities**:
- Validate input through the Event Validator
- Expand recurring events into occurrences for a range
- Apply edits and deletes to a single occurrence, to this and following, or to the whole series

### Component 5: Recurrence Expander

**Purpose**: Turns a recurrence rule into concrete occurrences within a range.

**Interface**:
```pascal
INTERFACE RecurrenceExpander
  expand(event: Event, range: DateRange): List<Occurrence>
END INTERFACE
```

**Responsibilities**:
- Generate occurrences for daily, weekly, monthly, and yearly rules
- Respect the end date or occurrence count
- Skip dates listed as exceptions
- Clamp monthly rules to the last valid day (for example, the 31st becomes the 30th or 28th)

### Component 6: Event Repository

**Purpose**: Persistence for events and settings.

**Interface**:
```pascal
INTERFACE EventRepository
  save(event: Event): Event
  findById(id): Event OR NULL
  findInRange(range: DateRange): List<Event>
  delete(id)
END INTERFACE
```

**Responsibilities**:
- `findInRange` returns single events that overlap the range and recurring events whose series could overlap it

### Component 7: Settings Service

**Purpose**: Stores user preferences.

**Interface**:
```pascal
INTERFACE SettingsService
  get(): Settings
  update(settings: Settings): Settings
END INTERFACE
```

## Data Models

### Model 1: Event

```pascal
STRUCTURE Event
  id: UUID
  title: String
  description: String OR NULL
  location: String OR NULL
  startUtc: Timestamp
  endUtc: Timestamp
  allDay: Boolean
  recurrence: RecurrenceRule OR NULL
  exceptions: List<Date>
  createdAt: Timestamp
  updatedAt: Timestamp
END STRUCTURE
```

**Validation Rules**:
- `title` is required, 1 to 200 characters after trimming
- `description` is at most 2000 characters
- `endUtc` is on or after `startUtc`
- For all-day events, start and end are whole days

### Model 2: RecurrenceRule

```pascal
STRUCTURE RecurrenceRule
  frequency: ENUM(DAILY, WEEKLY, MONTHLY, YEARLY)
  interval: Integer
  daysOfWeek: List<Weekday> OR NULL
  endDate: Date OR NULL
  count: Integer OR NULL
END STRUCTURE
```

**Validation Rules**:
- `interval` is at least 1
- `endDate` and `count` are not both set
- `daysOfWeek` is only allowed when `frequency` is WEEKLY

### Model 3: Occurrence

```pascal
STRUCTURE Occurrence
  eventId: UUID
  title: String
  startUtc: Timestamp
  endUtc: Timestamp
  allDay: Boolean
  isRecurring: Boolean
END STRUCTURE
```

### Model 4: Settings

```pascal
STRUCTURE Settings
  timeZone: String
  weekStartsOn: Weekday
  defaultView: ENUM(MONTH, WEEK, DAY)
END STRUCTURE
```

### Storage schema

```mermaid
erDiagram
    EVENT {
        uuid id PK
        string title
        string description
        string location
        timestamp start_utc
        timestamp end_utc
        boolean all_day
        json recurrence
        json exceptions
        timestamp created_at
        timestamp updated_at
    }
    SETTINGS {
        int id PK
        string time_zone
        string week_starts_on
        string default_view
    }
```

## Correctness Properties

### Property 1: Event time ordering

For every stored event, `endUtc >= startUtc`.

**Validates: Requirements 10.2, 4.3**

### Property 2: Occurrences overlap the requested range

For every occurrence returned by `listEvents(range)`, the occurrence overlaps `range`.

**Validates: Requirements 2.1, 2.2**

### Property 3: Non-recurring event range membership

For a non-recurring event, `listEvents(range)` returns it if and only if it overlaps `range`.

**Validates: Requirements 2.3, 2.4**

### Property 4: Create then fetch round trip

Creating an event and then fetching it returns the same field values.

**Validates: Requirements 3.1, 3.3**

### Property 5: Delete all removes the series

After `deleteEvent(id, all)`, no occurrence for `id` is returned for any range.

**Validates: Requirements 6.1**

### Property 6: Deleting one occurrence is isolated

After deleting one occurrence of a series, that date is absent and all other occurrences are unchanged.

**Validates: Requirements 6.2**

### Property 7: Recurrence limits are respected

Expanding a recurrence rule never returns more than `count` occurrences when `count` is set, and never returns an occurrence after `endDate` when it is set.

**Validates: Requirements 7.2, 7.3**

### Property 8: Deterministic expansion

The same date range and data always produce the same occurrences (expansion is deterministic).

**Validates: Requirements 7.6, 2.5**

### Property 9: Month view completeness

Month view contains a whole number of weeks, and every day of the displayed month appears exactly once.

**Validates: Requirements 1.2, 1.3**

## Error Handling

### Scenario 1: Invalid input

**Condition**: Validation fails (missing title, end before start, bad recurrence rule).
**Response**: API returns 400 with a field-level error list. The UI shows messages next to the fields.
**Recovery**: The user corrects the input and resubmits. No data is saved.

### Scenario 2: Event not found

**Condition**: Update or delete targets an ID that does not exist (for example, deleted in another tab).
**Response**: API returns 404. The UI shows a message.
**Recovery**: The UI reloads the visible range.

### Scenario 3: Storage failure

**Condition**: The database is unreachable or a write fails.
**Response**: API returns 503 and the change is not applied.
**Recovery**: The UI keeps the form open with the user's input so they can retry.

### Scenario 4: Invalid date range

**Condition**: `from` is after `to`, or the range exceeds the limit (assumed 62 days).
**Response**: API returns 400.
**Recovery**: The UI requests a valid range.

## Testing Strategy

### Unit Testing Approach

- Event Validator: each validation rule, with boundary cases.
- Recurrence Expander: each frequency, intervals above 1, month-end clamping, leap day, exceptions, count and end date limits.
- View State Manager: visible range for months that start on each weekday and for different week-start settings.

### Property-Based Testing Approach

Generate random events, rules, and ranges, and check the Correctness Properties above, mainly 2, 3, 7, 8, and 9.

**Property Test Library**: to be chosen to match the implementation language (for example fast-check for TypeScript or Hypothesis for Python).

### Integration Testing Approach

- API-to-database tests for create, read, update, delete, and range queries.
- UI tests for navigating views and for the create, edit, and delete flows.

## Performance Considerations

- Index `start_utc` and `end_utc` for range queries.
- Limit each range request (assumed 62 days) so expansion stays bounded.
- Expansion runs per request and is not stored.

## Security Considerations

- Validate and length-limit all input at the API boundary.
- Use parameterized queries only.
- Escape event text when rendering to prevent script injection.
- The assumed single-user scope means no authentication is designed here. If the app is exposed beyond one user, add authentication and per-user event ownership.

## Dependencies

- A relational database (for example SQLite or PostgreSQL).
- A time zone database for UTC conversion and display.
- A web UI framework and HTTP server, to be chosen at implementation time.
