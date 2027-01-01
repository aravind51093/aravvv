# Requirements Document

## Introduction

The Calendar feature lets a single user view and manage time-based events in a web application. The user browses month, week, and day views and creates, edits, and deletes events, including all-day and recurring events. Events persist between sessions. Times are stored in UTC and displayed in the user's configured time zone.

Out of scope: sharing, invitations, multi-user access control, reminders, external calendar sync (iCal, Google), and attachments.

## Glossary

- **Calendar_System**: The complete calendar application (UI, API, services, and storage).
- **Calendar_UI**: The browser component that renders views and handles user interaction.
- **View_State_Manager**: The component that holds the current view mode and visible date and derives the visible date range.
- **Calendar_API**: The HTTP boundary between the Calendar_UI and the services.
- **Event_Service**: The component containing business logic for events.
- **Event_Validator**: The component that validates event input.
- **Recurrence_Expander**: The component that turns a recurrence rule into occurrences within a date range.
- **Event_Repository**: The component that persists events.
- **Settings_Service**: The component that stores user preferences.
- **Event**: A stored calendar entry with a title, start and end time, all-day flag, optional description, optional location, optional recurrence rule, and exception dates.
- **Occurrence**: A concrete instance of an Event within a date range. A non-recurring Event has one Occurrence.
- **Recurrence_Rule**: A rule with a frequency (DAILY, WEEKLY, MONTHLY, YEARLY), an interval, optional days of week, and an optional end date or occurrence count.
- **Series**: A recurring Event and all of its Occurrences.
- **Edit_Scope**: The extent of an edit or delete on a Series: this (one Occurrence), following (this and later Occurrences), or all.
- **Date_Range**: A pair of start and end dates, with the start not after the end.
- **Settings**: User preferences: time zone, week start day, and default view.
- **View_Mode**: One of MONTH, WEEK, or DAY.
- **Max_Range**: The maximum Date_Range length accepted by the Calendar_API, 62 days.

## Requirements

### Requirement 1: View the Calendar in Month, Week, and Day Modes

**User Story:** As a user, I want to see my events in month, week, and day views, so that I can understand my schedule at different levels of detail.

#### Acceptance Criteria

1. WHEN the user selects a View_Mode, THE Calendar_UI SHALL render the selected view for the current visible date.
2. WHEN the month view is rendered, THE View_State_Manager SHALL produce a visible range that contains a whole number of weeks and includes the leading and trailing days of adjacent months.
3. WHEN the month view is rendered, THE Calendar_UI SHALL display every day of the displayed month exactly once.
4. WHILE the visible range includes the current date, THE Calendar_UI SHALL highlight the current date.
5. WHEN the user selects previous, next, or today, THE View_State_Manager SHALL move the visible date by one View_Mode unit backward, one View_Mode unit forward, or to the current date, respectively.
6. WHEN the visible range changes, THE Calendar_UI SHALL request the Occurrences for the new visible range from the Calendar_API.
7. THE Calendar_UI SHALL display Occurrence times in the time zone stored in the Settings.

### Requirement 2: List Occurrences in a Date Range

**User Story:** As a user, I want the calendar to show only the events that fall within the visible dates, so that each view is accurate.

#### Acceptance Criteria

1. WHEN a Date_Range is requested, THE Event_Service SHALL return every Occurrence that overlaps the Date_Range.
2. WHEN a Date_Range is requested, THE Event_Service SHALL exclude every Occurrence that does not overlap the Date_Range.
3. WHEN a non-recurring Event overlaps a requested Date_Range, THE Event_Service SHALL return the Event as one Occurrence.
4. WHEN a non-recurring Event does not overlap a requested Date_Range, THE Event_Service SHALL omit the Event from the result.
5. WHEN the same Date_Range is requested twice with unchanged stored data, THE Event_Service SHALL return identical Occurrences.
6. WHEN a Date_Range is requested, THE Event_Repository SHALL return single Events that overlap the Date_Range and recurring Events whose Series could overlap the Date_Range.

### Requirement 3: Create Events

**User Story:** As a user, I want to create events, so that I can record what I plan to do.

#### Acceptance Criteria

1. WHEN the user submits valid event input, THE Event_Service SHALL save a new Event and return the saved Event.
2. WHEN a new Event is saved, THE Calendar_API SHALL respond with status 201.
3. WHEN an Event is created and then fetched by its identifier, THE Event_Service SHALL return an Event with the same field values as the submitted input.
4. WHEN an Event is created, THE Calendar_UI SHALL display the new Event in the current view.
5. WHEN the user selects a date in the Calendar_UI, THE Calendar_UI SHALL open the event form in create mode for that date.
6. THE Event_Service SHALL accept an optional description and an optional location on each Event.

### Requirement 4: Validate Event Input

**User Story:** As a user, I want invalid event input rejected with clear messages, so that I can correct mistakes and keep my data consistent.

#### Acceptance Criteria

1. IF a submitted Event has a title that is empty or longer than 200 characters after trimming, THEN THE Event_Validator SHALL reject the input with a field-level error for title.
2. IF a submitted Event has a description longer than 2000 characters, THEN THE Event_Validator SHALL reject the input with a field-level error for description.
3. IF a submitted Event has an endUtc before its startUtc, THEN THE Event_Validator SHALL reject the input with a field-level error for the time fields.
4. IF a submitted all-day Event has a start or end that is not a whole day, THEN THE Event_Validator SHALL reject the input with a field-level error for the time fields.
5. IF a submitted Recurrence_Rule has an interval less than 1, THEN THE Event_Validator SHALL reject the input with a field-level error for the recurrence fields.
6. IF a submitted Recurrence_Rule has both an end date and an occurrence count set, THEN THE Event_Validator SHALL reject the input with a field-level error for the recurrence fields.
7. IF a submitted Recurrence_Rule has days of week set while its frequency is not WEEKLY, THEN THE Event_Validator SHALL reject the input with a field-level error for the recurrence fields.
8. WHEN the Event_Validator rejects input, THE Calendar_API SHALL respond with status 400 and a field-level error list.
9. WHEN the Calendar_API responds with a field-level error list, THE Calendar_UI SHALL display the messages next to the corresponding fields and SHALL NOT save the input.

### Requirement 5: Edit Events and Recurring Series

**User Story:** As a user, I want to edit single events and recurring series, so that I can keep my calendar accurate as plans change.

#### Acceptance Criteria

1. WHEN the user selects an existing Occurrence, THE Calendar_UI SHALL open the event form in edit mode populated with that Occurrence's Event data.
2. WHEN the user submits an edit with Edit_Scope this, THE Event_Service SHALL apply the change to only the selected Occurrence and add the original date to the exceptions of the Series.
3. WHEN the user submits an edit with Edit_Scope following, THE Event_Service SHALL apply the change to the selected Occurrence and all later Occurrences of the Series, leaving earlier Occurrences unchanged.
4. WHEN the user submits an edit with Edit_Scope all, THE Event_Service SHALL apply the change to every Occurrence of the Series.
5. WHEN an edit is saved, THE Event_Service SHALL validate the edited input through the Event_Validator before saving.
6. WHEN an Event is updated, THE Calendar_UI SHALL reflect the change in the current view.

### Requirement 6: Delete Events and Recurring Series

**User Story:** As a user, I want to delete a single event, a set of future occurrences, or an entire series, so that I can remove events I no longer need.

#### Acceptance Criteria

1. WHEN the user deletes an Event with Edit_Scope all, THE Event_Service SHALL remove the Event so that no Occurrence for its identifier is returned for any Date_Range.
2. WHEN the user deletes one Occurrence of a Series with Edit_Scope this, THE Event_Service SHALL exclude that date from future expansions while leaving all other Occurrences of the Series unchanged.
3. WHEN the user deletes Occurrences with Edit_Scope following, THE Event_Service SHALL remove the selected Occurrence and all later Occurrences while leaving earlier Occurrences unchanged.
4. WHEN an Event or Occurrence is deleted, THE Calendar_UI SHALL remove it from the current view.

### Requirement 7: Expand Recurring Events into Occurrences

**User Story:** As a user, I want recurring events to automatically produce occurrences on the correct dates, so that I do not have to create each instance manually.

#### Acceptance Criteria

1. WHEN a Recurrence_Rule has frequency DAILY, WEEKLY, MONTHLY, or YEARLY, THE Recurrence_Expander SHALL generate Occurrences spaced according to the frequency and interval.
2. IF a Recurrence_Rule has an occurrence count set, THEN THE Recurrence_Expander SHALL NOT generate more Occurrences than the count.
3. IF a Recurrence_Rule has an end date set, THEN THE Recurrence_Expander SHALL NOT generate an Occurrence dated after the end date.
4. IF a date listed in an Event's exceptions would otherwise produce an Occurrence, THEN THE Recurrence_Expander SHALL omit that Occurrence.
5. WHEN a MONTHLY Recurrence_Rule generates an Occurrence for a day that does not exist in the target month, THE Recurrence_Expander SHALL clamp the Occurrence to the last valid day of that month.
6. WHEN the Recurrence_Expander expands the same Event and the same Date_Range against unchanged data, THE Recurrence_Expander SHALL return the same Occurrences every time.

### Requirement 8: Manage Settings

**User Story:** As a user, I want to configure my time zone, week start day, and default view, so that the calendar matches my preferences.

#### Acceptance Criteria

1. THE Settings_Service SHALL store a time zone, a week start day, and a default View_Mode for the user.
2. WHEN the user updates Settings, THE Settings_Service SHALL persist the updated values and return them.
3. WHERE the user has not changed the week start day, THE Settings_Service SHALL default the week start day to Monday.
4. WHEN the Calendar_UI loads, THE Calendar_UI SHALL open in the View_Mode stored in Settings.

### Requirement 9: Handle Errors from the Calendar API

**User Story:** As a user, I want clear feedback when something goes wrong, so that I understand what happened and what to do next.

#### Acceptance Criteria

1. IF an update or delete targets an Event identifier that does not exist, THEN THE Calendar_API SHALL respond with status 404.
2. WHEN the Calendar_API responds with status 404, THE Calendar_UI SHALL show a message and reload the visible range.
3. IF a write to the Event_Repository fails, THEN THE Calendar_API SHALL respond with status 503 and SHALL NOT apply the change.
4. WHEN the Calendar_API responds with status 503, THE Calendar_UI SHALL keep the event form open with the user's input.
5. IF a requested Date_Range has a start after its end, THEN THE Calendar_API SHALL respond with status 400.
6. IF a requested Date_Range exceeds Max_Range, THEN THE Calendar_API SHALL respond with status 400.

### Requirement 10: Persist Events Between Sessions

**User Story:** As a user, I want my events to remain available after I close and reopen the application, so that my calendar data is durable.

#### Acceptance Criteria

1. THE Event_Repository SHALL persist every saved Event so that it is retrievable after the application restarts.
2. THE Event_Repository SHALL persist every stored Event so that endUtc is on or after startUtc.
