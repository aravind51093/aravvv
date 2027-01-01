# Requirements Document

## Introduction

This feature produces a weekly timetable for Class X. Each school day contains 6 teaching periods and a fixed set of non-teaching Breaks. The Timetable_System lets an administrator define the school day, assign subjects and teachers to periods, and view the resulting timetable.

The school day follows a fixed daily schedule (not administrator-configurable): Period 1 starts at 09:00; Period 2 follows immediately; a 15-minute Break runs 11:00–11:15; teaching continues; a Lunch Break runs 12:15–12:45; teaching continues; a Break runs 14:45–15:00; Period 6 (the final period) runs 15:00–16:00. Each School_Day has exactly 6 Periods and exactly 3 Breaks (the 11:00 break, Lunch, and the 14:45 break), in that fixed chronological arrangement, every day, Monday to Friday.

## Glossary

- **Timetable_System**: The software that creates, validates, stores and displays the Class X timetable.
- **Class_X**: The single class (grade 10) for which the timetable is created.
- **School_Day**: One working day, from the start of the first Period (09:00) to the end of the last Period (16:00), including all Breaks, following the Fixed_Daily_Schedule.
- **Fixed_Daily_Schedule**: The non-configurable sequence of 6 Periods and 3 Breaks (11:00–11:15, Lunch 12:15–12:45, 14:45–15:00) with their clock times, identical on every School_Day.
- **Period**: A teaching slot of fixed duration, positioned per the Fixed_Daily_Schedule, in which one Subject is taught by one Teacher.
- **Break**: A non-teaching interval within a School_Day, positioned per the Fixed_Daily_Schedule. There are exactly 3 Breaks per School_Day: a 15-minute Break (11:00–11:15), Lunch (12:15–12:45), and a 15-minute Break (14:45–15:00).
- **Subject**: A course taught to Class_X (for example Mathematics).
- **Teacher**: A person assigned to teach one or more Subjects.
- **Slot**: A specific Period on a specific School_Day.
- **Administrator**: The user who configures and edits the timetable.
- **Student**: A member of Class_X who views the timetable.
- **Weekly_Load**: The number of Periods per week assigned to a Subject.

## Requirements

### Requirement 1: School Day Structure

**User Story:** As an Administrator, I want the school day to follow a fixed, predictable structure, so that every day has 6 periods and breaks at the same times.

#### Acceptance Criteria

1. THE Timetable_System SHALL define exactly 6 Periods in each School_Day, per the Fixed_Daily_Schedule.
2. THE Timetable_System SHALL define exactly 3 Breaks in each School_Day: a 15-minute Break from 11:00 to 11:15, a Lunch Break from 12:15 to 12:45, and a 15-minute Break from 14:45 to 15:00.
3. THE Timetable_System SHALL place each Break between two consecutive Periods, so that at least one Period precedes it and at least one Period follows it.
4. THE Timetable_System SHALL fix Period 1 to start at 09:00 and Period 6 (the final period) to run from 15:00 to 16:00, with every Period and Break positioned per the Fixed_Daily_Schedule, each item starting at the end time of the preceding item with no gaps or overlaps between items.
5. THE Timetable_System SHALL NOT allow the Administrator to configure the school start time, Period duration, or Break placement; the Fixed_Daily_Schedule is identical for every School_Day and is not editable.
6. THE Timetable_System SHALL apply the same Fixed_Daily_Schedule to every School_Day, Monday to Friday.

### Requirement 2: Subject and Teacher Management

**User Story:** As an Administrator, I want to manage the Subjects and Teachers of Class X, so that I can fill the timetable.

#### Acceptance Criteria

1. WHEN the Administrator adds a Subject with a name of 1 to 50 characters (after trimming leading and trailing whitespace) and a Weekly_Load that is a whole number from 1 to 30, THE Timetable_System SHALL store the Subject name and its Weekly_Load and show the Subject in the Subject list.
2. WHEN the Administrator assigns an existing Teacher to an existing Subject, THE Timetable_System SHALL record the assignment so that the Subject has exactly one Teacher, replacing any previous Teacher of that Subject, and one Teacher may be assigned to several Subjects.
3. IF the Administrator adds a Subject whose name matches an existing Subject name, ignoring letter case and leading and trailing whitespace, THEN THE Timetable_System SHALL reject the Subject, report the duplicate name, and leave the stored Subjects unchanged.
4. IF the Administrator enters a Weekly_Load that is not a whole number from 1 to 30, THEN THE Timetable_System SHALL reject the value, report an error stating the allowed range of 1 to 30, and leave the stored Subjects unchanged.
5. IF the Administrator enters a Subject name or Teacher name that is empty, consists only of whitespace, or exceeds 50 characters, THEN THE Timetable_System SHALL reject the entry, report an error stating the allowed length of 1 to 50 characters, and leave the stored data unchanged.
6. IF the Administrator assigns a Teacher to a Subject and either the Teacher or the Subject does not exist, THEN THE Timetable_System SHALL reject the assignment, report which one does not exist, and leave existing assignments unchanged
7. Tamil,English,Maths,Science,History and Geography are six subjects

### Requirement 3: Slot Assignment

**User Story:** As an Administrator, I want to assign Subjects to Slots, so that the weekly timetable is complete.

#### Acceptance Criteria

1. WHEN the Administrator assigns a Subject that has an assigned Teacher to an empty Slot, THE Timetable_System SHALL record the Subject and its Teacher for that Slot.
2. THE Timetable_System SHALL allow at most one Subject in each Slot.
3. IF the Administrator assigns a Subject to a Slot that already has a Subject, THEN THE Timetable_System SHALL reject the assignment, report the conflicting Slot by School_Day and Period number, and keep the existing Slot content unchanged.
4. IF the Administrator assigns a Teacher to two Slots at the same School_Day and Period number, THEN THE Timetable_System SHALL reject the assignment, report the Teacher conflict with the Teacher name and the School_Day and Period number, and keep all existing Slot assignments unchanged.
5. IF the Administrator assigns a Subject that has no assigned Teacher to a Slot, THEN THE Timetable_System SHALL reject the assignment, report that the Subject has no Teacher, and keep the Slot unchanged.
6. IF the Administrator assigns a Subject to a Slot and the Subject already occupies a number of Slots equal to its Weekly_Load, THEN THE Timetable_System SHALL reject the assignment, report that the Weekly_Load is already reached, and keep the Slot unchanged.
7. WHEN the Administrator assigns or removes a Subject in a Slot, THE Timetable_System SHALL compare the sum of all Weekly_Loads with the total number of Slots in the week (30 Slots, being 6 Periods on each of the 5 School_Days).
8. IF the sum of all Weekly_Loads differs from 30, THEN THE Timetable_System SHALL report the signed difference (sum minus 30) and mark the timetable as incomplete.
9. WHEN the Administrator removes a Subject from a Slot, THE Timetable_System SHALL mark that Slot as empty and keep all other Slots unchanged.
10. IF the Administrator manually assigns a Subject to a Slot on a School_Day on which that Subject already occupies a Slot, THEN THE Timetable_System SHALL reject the assignment, report that the Subject is already scheduled on that School_Day, and keep the Slot unchanged. Each Subject SHALL occupy at most 1 Slot per School_Day via manual assignment.


### Requirement 4: Automatic Timetable Generation

**User Story:** As an Administrator, I want the timetable generated automatically, so that I do not have to fill every Slot by hand.

#### Acceptance Criteria

1. WHEN the Administrator requests timetable generation, THE Timetable_System SHALL fill every empty Slot so that, counting existing manual assignments, each Subject occupies exactly as many Slots in the week as its Weekly_Load.
2. WHEN the Administrator requests timetable generation, THE Timetable_System SHALL keep every existing manual assignment unchanged in its day, period position, Subject and Teacher.
3. WHEN the Administrator requests timetable generation, THE Timetable_System SHALL generate a timetable in which no Teacher is assigned to two Slots at the same day and period position.
4. WHEN the Administrator requests timetable generation, THE Timetable_System SHALL generate a timetable in which each Subject appears no more than 2 times in each School_Day.
5. IF the sum of all Weekly_Loads differs from the total number of Slots in the week (30 Slots, based on 5 School_Days of 6 Periods), THEN THE Timetable_System SHALL reject the generation request, report the difference, and leave all Slots unchanged.
6. IF the existing manual assignments already violate the Teacher conflict rule (criterion 3), the maximum of 2 appearances of a Subject in a School_Day (criterion 4), or a Subject's Weekly_Load, THEN THE Timetable_System SHALL reject the generation request, report the violated rule and the conflicting Slots, and leave all Slots unchanged.
7. IF no timetable satisfying criteria 1 to 4 can be found within 30 seconds, THEN THE Timetable_System SHALL stop generation, report a single rule (Weekly_Load, Teacher conflict, or maximum of 2 appearances of a Subject in a School_Day) that prevents generation — the first one detected, if more than one rule jointly makes a solution infeasible — and leave all Slots unchanged.
8. WHEN generation completes successfully, THE Timetable_System SHALL notify the Administrator that generation succeeded and report the number of Slots that were filled.

### Requirement 5: Timetable Viewing

**User Story:** As a Student, I want to view the timetable, so that I know what is taught and when.

#### Acceptance Criteria

1. WHEN a Student opens the timetable, THE Timetable_System SHALL display each of the 5 School_Days (Monday to Friday) with its 6 Periods and its 3 Breaks in ascending order of start time, per the Fixed_Daily_Schedule, with each Break positioned between two consecutive Periods.
2. WHEN a Student opens the timetable, THE Timetable_System SHALL display, for each Period that has a Subject assigned, the start time and end time in 24-hour HH:MM format, the Subject name and the Teacher name.
3. WHEN a Student opens the timetable, THE Timetable_System SHALL display each Break with its start time and end time in 24-hour HH:MM format and the label "Break" (the Lunch Break labeled "Lunch").
4. WHILE a Slot is empty, THE Timetable_System SHALL display that Slot with its start time, end time and the label "Unassigned" in place of the Subject name and Teacher name.
5. IF no timetable has been saved or loaded when a Student opens the timetable, THEN THE Timetable_System SHALL display a message indicating that no timetable is available and SHALL NOT display any Period or Break.
6. IF the timetable cannot be retrieved when a Student opens the timetable, THEN THE Timetable_System SHALL display an error message indicating that the timetable could not be loaded and SHALL NOT display partial timetable data.

### Requirement 6: Persistence and Export

**User Story:** As an Administrator, I want the timetable saved and exportable, so that I can reuse and share it.

#### Acceptance Criteria

1. WHEN the Administrator saves the timetable, THE Timetable_System SHALL persist the school day structure, Subjects, Teachers and Slot assignments within 2 seconds and display a confirmation to the Administrator.
2. IF saving the timetable fails, THEN THE Timetable_System SHALL display an error message indicating the save failed, and SHALL retain the previously saved timetable unchanged.
3. WHEN the Timetable_System starts and a saved timetable exists, THE Timetable_System SHALL load the most recently saved timetable within 3 seconds.
4. IF the Timetable_System starts and no saved timetable exists or the most recently saved timetable cannot be loaded, THEN THE Timetable_System SHALL start with an empty timetable and display a message indicating that no timetable was loaded and the reason.
5. WHEN the Administrator requests an export, THE Timetable_System SHALL produce a JSON representation containing the school day structure, Subjects, Teachers and Slot assignments, within 2 seconds for a timetable of up to 10 Subjects, 20 Teachers and 60 Slots.
6. WHEN the Administrator provides a JSON representation of a timetable, THE Timetable_System SHALL parse it into a timetable object.
7. IF a JSON representation is not syntactically valid JSON or violates the school day structure, THEN THE Timetable_System SHALL reject the input, display an error message identifying the nature of the failure (malformed JSON or school day structure violation) and the location of the first offending element, and SHALL leave the current timetable unchanged.
8. FOR ALL valid timetables, exporting to JSON, parsing the result and exporting again SHALL produce an equivalent timetable (round-trip property), where equivalent means identical school day structure, Subjects, Teachers and Slot assignments.
