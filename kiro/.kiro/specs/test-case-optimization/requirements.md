# Requirements Document

## Introduction

The Test_Case_Optimizer is a Python command-line tool, built on openpyxl, that reduces an Excel test suite. It removes duplicate test cases and merges overlapping test cases without losing coverage. The tool writes a new workbook containing the reduced suite and a mapping sheet that records every merged or removed case and the reason. The original workbook is never modified. Rewriting cases for clarity and adding new coverage are out of scope.

## Glossary

- **Test_Case_Optimizer**: The Python tool described in this document.
- **Source_Workbook**: The input .xlsx file containing the original test suite.
- **Output_Workbook**: The new .xlsx file written by the Test_Case_Optimizer.
- **Test_Case**: One row of the test suite sheet, identified by an ID and having a title, steps, and an expected result.
- **ID_Column**: The column holding the unique identifier of each Test_Case.
- **Title_Column**: The column holding the title of each Test_Case.
- **Steps_Column**: The column holding the ordered actions of each Test_Case.
- **Expected_Result_Column**: The column holding the expected outcome of each Test_Case.
- **Normalized_Text**: Text after trimming leading and trailing whitespace, collapsing repeated whitespace, and lowercasing.
- **Duplicate_Case**: A Test_Case whose Normalized_Text of steps and expected result equals that of another Test_Case.
- **Overlapping_Case**: A Test_Case whose steps and expected-result checks are fully contained in another single Test_Case, so that retaining the containing Test_Case preserves every step and every check of the contained one.
- **Retained_Case**: A Test_Case present in the Reduced_Suite_Sheet.
- **Reduced_Suite_Sheet**: The sheet in the Output_Workbook holding the Retained_Cases.
- **Mapping_Sheet**: The sheet in the Output_Workbook recording the disposition of every original Test_Case.
- **Disposition**: The outcome for an original Test_Case: retained, merged into a Retained_Case, or removed with a reason.

## Requirements

### Requirement 1

**User Story:** As a QA engineer, I want to supply the workbook by path or have the tool find it, so that I can run the tool without moving files.

#### Acceptance Criteria

1. WHEN a path argument is supplied, THE Test_Case_Optimizer SHALL use the file at that path as the Source_Workbook.
2. WHEN no path argument is supplied, THE Test_Case_Optimizer SHALL search the current working directory for files matching *.xlsx.
3. WHEN no path argument is supplied and exactly one .xlsx file is found, THE Test_Case_Optimizer SHALL use that file as the Source_Workbook.
4. IF no path argument is supplied and more than one .xlsx file is found, THEN THE Test_Case_Optimizer SHALL list the candidate file names and exit with a non-zero status code without writing an Output_Workbook.
5. IF no path argument is supplied and no .xlsx file is found, THEN THE Test_Case_Optimizer SHALL report that no workbook was found and exit with a non-zero status code.
6. IF the supplied path does not exist or cannot be opened as an .xlsx workbook, THEN THE Test_Case_Optimizer SHALL report the path and the failure cause and exit with a non-zero status code.
7. WHERE a sheet-name argument is supplied, THE Test_Case_Optimizer SHALL read Test_Cases from the named sheet.
8. WHERE no sheet-name argument is supplied, THE Test_Case_Optimizer SHALL read Test_Cases from the first sheet that contains a header row with all four required columns.

### Requirement 2

**User Story:** As a QA engineer, I want the tool to detect the ID, title, steps, and expected-result columns from headers, so that it works with my existing layout.

#### Acceptance Criteria

1. WHEN reading a sheet, THE Test_Case_Optimizer SHALL locate the header row within the first 20 rows by finding a row that matches all four required columns.
2. THE Test_Case_Optimizer SHALL match header cells to the ID_Column, Title_Column, Steps_Column, and Expected_Result_Column by comparing Normalized_Text against a configurable list of header aliases.
3. THE Test_Case_Optimizer SHALL include in the default aliases at least "id", "test case id", "tc id", "title", "test case title", "name", "summary", "steps", "test steps", "procedure", "expected result", "expected results", and "expected".
4. WHERE column-name override arguments are supplied, THE Test_Case_Optimizer SHALL use the overriding header names in place of the default aliases for the corresponding column.
5. IF a required column cannot be detected, THEN THE Test_Case_Optimizer SHALL report the missing column names and the headers found, and exit with a non-zero status code without writing an Output_Workbook.
6. IF more than one header cell matches the same required column, THEN THE Test_Case_Optimizer SHALL report the ambiguous header names and exit with a non-zero status code without writing an Output_Workbook.
7. THE Test_Case_Optimizer SHALL preserve all columns of the Source_Workbook, including those not detected as required, in the Reduced_Suite_Sheet in their original order.

### Requirement 3

**User Story:** As a QA engineer, I want the original workbook left untouched, so that I can always return to the source suite.

#### Acceptance Criteria

1. THE Test_Case_Optimizer SHALL open the Source_Workbook in read-only mode.
2. THE Test_Case_Optimizer SHALL write results to a new file in the same directory as the Source_Workbook, named with the Source_Workbook base name followed by "_optimized.xlsx", unless an output path argument is supplied.
3. IF the output path resolves to the same file as the Source_Workbook, THEN THE Test_Case_Optimizer SHALL report the conflict and exit with a non-zero status code without writing any file.
4. IF the output file already exists and no overwrite argument is supplied, THEN THE Test_Case_Optimizer SHALL report the conflict and exit with a non-zero status code without modifying the existing file.
5. WHEN the Test_Case_Optimizer completes, THE Source_Workbook SHALL have a byte-for-byte identical content to its content before the run.

### Requirement 4

**User Story:** As a QA engineer, I want exact duplicates removed, so that the suite does not execute the same test twice.

#### Acceptance Criteria

1. WHEN two or more Test_Cases are Duplicate_Cases, THE Test_Case_Optimizer SHALL retain the Test_Case that appears first in the Source_Workbook and remove the others.
2. WHEN a Duplicate_Case is removed, THE Test_Case_Optimizer SHALL record in the Mapping_Sheet the removed ID, the Retained_Case ID, the Disposition "removed - duplicate", and a reason stating that steps and expected result match after normalization.
3. THE Test_Case_Optimizer SHALL compare Duplicate_Cases using the Normalized_Text of the Steps_Column and the Expected_Result_Column and SHALL ignore differences in the ID_Column and the Title_Column.
4. WHEN Test_Cases have identical steps and different expected results, THE Test_Case_Optimizer SHALL treat the Test_Cases as distinct.

### Requirement 5

**User Story:** As a QA engineer, I want overlapping cases merged, so that the suite is smaller while every check is still executed.

#### Acceptance Criteria

1. WHEN a Test_Case is an Overlapping_Case of another Test_Case, THE Test_Case_Optimizer SHALL retain the containing Test_Case and merge the contained Test_Case into the containing Test_Case.
2. WHEN a Test_Case is merged, THE Test_Case_Optimizer SHALL record in the Mapping_Sheet the merged ID, the containing Retained_Case ID, the Disposition "merged", and a reason naming the steps and expected-result checks covered by the containing Test_Case.
3. THE Test_Case_Optimizer SHALL split the Steps_Column and the Expected_Result_Column into individual items by line breaks, numbered-list prefixes, or bullet prefixes, and SHALL compare items by Normalized_Text.
4. WHEN a Test_Case has the same step items as another Test_Case in the same order and a strict subset of the expected-result items, THE Test_Case_Optimizer SHALL treat the Test_Case as an Overlapping_Case of the other Test_Case.
5. IF the contained and containing Test_Cases differ in the order of step items, THEN THE Test_Case_Optimizer SHALL retain both Test_Cases.
6. WHEN more than one Test_Case could contain a given Test_Case, THE Test_Case_Optimizer SHALL select the containing Test_Case with the greatest number of items, and the first in source order when item counts are equal.
7. WHEN a contained Test_Case is itself the container of another Test_Case, THE Test_Case_Optimizer SHALL map the transitively contained Test_Case to the final Retained_Case.
8. THE Test_Case_Optimizer SHALL retain the original text of the containing Test_Case unchanged in the Reduced_Suite_Sheet.

### Requirement 6

**User Story:** As a QA lead, I want proof that no coverage was lost, so that I can approve the reduced suite.

#### Acceptance Criteria

1. THE Test_Case_Optimizer SHALL assign exactly one Disposition to every original Test_Case.
2. THE Mapping_Sheet SHALL contain one row for every original Test_Case, including Retained_Cases.
3. THE Mapping_Sheet SHALL contain the columns original ID, original title, original row number, Disposition, Retained_Case ID, and reason.
4. WHEN a Test_Case is retained without change, THE Test_Case_Optimizer SHALL record the Disposition "retained" with its own ID as the Retained_Case ID.
5. THE Test_Case_Optimizer SHALL verify before writing that every removed or merged Test_Case maps to a Retained_Case present in the Reduced_Suite_Sheet.
6. IF the verification in criterion 5 fails, THEN THE Test_Case_Optimizer SHALL report the unmapped IDs and exit with a non-zero status code without writing an Output_Workbook.
7. THE Test_Case_Optimizer SHALL verify before writing that the count of Mapping_Sheet rows equals the count of original Test_Cases, and the count of Retained_Cases plus removed and merged Test_Cases equals the count of original Test_Cases.
8. WHEN two Test_Cases do not meet the definition of Duplicate_Case or Overlapping_Case, THE Test_Case_Optimizer SHALL retain both Test_Cases.

### Requirement 7

**User Story:** As a QA engineer, I want input anomalies handled predictably, so that bad rows do not corrupt the result.

#### Acceptance Criteria

1. WHEN a row below the header has all cells empty, THE Test_Case_Optimizer SHALL skip the row and exclude the row from the Mapping_Sheet.
2. IF a Test_Case has an empty ID_Column value, THEN THE Test_Case_Optimizer SHALL retain the Test_Case, record the source row number as its identifier in the Mapping_Sheet, and report a warning.
3. IF two Test_Cases have the same non-empty ID_Column value, THEN THE Test_Case_Optimizer SHALL treat both as distinct Test_Cases identified by ID and row number, and report a warning.
4. IF a Test_Case has an empty Steps_Column value and an empty Expected_Result_Column value, THEN THE Test_Case_Optimizer SHALL retain the Test_Case and exclude the Test_Case from duplicate and overlap comparison.
5. IF a Test_Case has a formula in the Steps_Column or Expected_Result_Column, THEN THE Test_Case_Optimizer SHALL compare the cached value of the formula.
6. THE Test_Case_Optimizer SHALL preserve the source order of Retained_Cases in the Reduced_Suite_Sheet.

### Requirement 8

**User Story:** As a QA engineer, I want a run summary, so that I can see the size of the reduction at a glance.

#### Acceptance Criteria

1. WHEN the Test_Case_Optimizer completes, THE Test_Case_Optimizer SHALL print the original count, Retained_Case count, removed duplicate count, merged count, and the Output_Workbook path.
2. WHERE a dry-run argument is supplied, THE Test_Case_Optimizer SHALL print the summary and write no Output_Workbook.
3. WHEN the Test_Case_Optimizer completes successfully, THE Test_Case_Optimizer SHALL exit with status code 0.

### Requirement 9

**User Story:** As a project owner, I want the scope held to reduction only, so that the suite content stays authoritative.

#### Acceptance Criteria

1. THE Test_Case_Optimizer SHALL copy the cell values of every Retained_Case into the Reduced_Suite_Sheet without altering titles, steps, or expected results.
2. THE Test_Case_Optimizer SHALL add no Test_Case to the Output_Workbook that is absent from the Source_Workbook.
3. THE Test_Case_Optimizer SHALL leave all sheets of the Source_Workbook other than the suite sheet out of the Reduced_Suite_Sheet.
