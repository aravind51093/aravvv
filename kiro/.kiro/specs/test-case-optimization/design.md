# Design Document

## Overview

The Test_Case_Optimizer is a Python command-line tool that reads an Excel test suite via `openpyxl`, classifies every test case as **retained**, **removed (duplicate)**, or **merged (overlapping)**, and writes a new workbook containing a reduced suite sheet plus a mapping sheet that documents the disposition of every original case. The source workbook is opened read-only and never modified. All classification logic is implemented as pure functions over in-memory data structures so it can be property-tested without any file I/O or `openpyxl` dependency in the core logic.

The tool is organized into five layers:

1. **CLI layer** — argument parsing, orchestration, exit codes, printed summary.
2. **Discovery layer** — locating the source workbook and resolving the output path.
3. **Extraction layer** — reading the workbook, locating the header row, mapping headers to columns, and producing plain `TestCase` records (isolates all `openpyxl` reading concerns).
4. **Optimization layer** — pure logic that classifies cases as duplicate/overlapping/retained and produces a `Disposition` for every input case. This layer has no I/O and is the primary target for property-based testing.
5. **Writer layer** — pure data (`ReducedSuite`, `MappingRow` lists) turned into a new workbook (isolates all `openpyxl` writing concerns).

```
          ┌─────────────┐
 argv ──► │  CLI Layer  │
          └──────┬──────┘
                 │
      ┌──────────┼────────────┐
      ▼          ▼             ▼
 ┌─────────┐ ┌──────────┐ ┌──────────┐
 │Discovery│ │Extraction│ │  Writer  │
 └─────────┘ └────┬─────┘ └────┬─────┘
                   ▼            ▲
            ┌──────────────┐    │
            │ Optimization │────┘
            │   (pure)     │
            └──────────────┘
```

## Architecture

### Module Layout

```
test_case_optimizer/
  __init__.py
  cli.py            # argument parsing, orchestration, exit codes, summary printing
  discovery.py       # workbook discovery, output path resolution, conflict checks
  extraction.py       # header detection, column mapping, TestCase extraction
  normalize.py        # Normalized_Text, item splitting (steps/expected lists)
  optimize.py         # pure classification engine: duplicates, overlaps, dispositions
  writer.py            # Reduced_Suite_Sheet + Mapping_Sheet construction and workbook write
  models.py            # dataclasses: TestCase, Disposition, MappingRow, OptimizationResult
  errors.py            # typed exceptions mapped to exit codes
tests/
  test_normalize.py
  test_extraction.py
  test_optimize_properties.py   # property-based tests (Hypothesis)
  test_writer.py
  test_cli.py
```

### Technology Choices

- **Language**: Python 3.
- **Excel I/O**: `openpyxl` (already specified by requirements). Read with `read_only=True, data_only=False` to access both displayed/cached values and formulas as needed, falling back to cached formula values per Requirement 7.5.
- **CLI parsing**: `argparse` from the standard library.
- **Property-based testing**: `hypothesis`.
- **Unit testing**: `pytest`.

## Components and Interfaces

### models.py

```python
from dataclasses import dataclass, field
from enum import Enum
from typing import Optional

class DispositionKind(str, Enum):
    RETAINED = "retained"
    REMOVED_DUPLICATE = "removed - duplicate"
    MERGED = "merged"

@dataclass(frozen=True)
class TestCase:
    identifier: str          # ID_Column value, or f"row:{row_number}" if blank (Req 7.2)
    has_explicit_id: bool
    title: str
    steps_raw: str
    expected_raw: str
    row_number: int          # 1-based source row number
    extra_cells: dict        # column_name -> raw value, for non-required columns (Req 2.7)
    is_blank_content: bool   # True when steps_raw and expected_raw are both empty (Req 7.4)

@dataclass(frozen=True)
class Disposition:
    case_identifier: str
    kind: DispositionKind
    retained_case_identifier: str
    reason: str

@dataclass(frozen=True)
class OptimizationResult:
    dispositions: list       # list[Disposition], one per input TestCase, same order as input
    retained_order: list     # list[str] of identifiers, in source order, for Reduced_Suite_Sheet
```

### normalize.py

```python
def normalize_text(text: str) -> str:
    """Trim, collapse internal whitespace runs to a single space, lowercase."""

def split_items(text: str) -> list[str]:
    """Split text into items by line breaks, numbered-list prefixes
    (e.g. '1.', '2)'), or bullet prefixes (e.g. '-', '*', '•').
    Each item is returned with normalize_text already applied."""
```

`split_items` is the single source of truth for turning free-form `steps_raw` / `expected_raw` text into ordered item lists, used by both the duplicate comparator (Requirement 4.3) and the overlap comparator (Requirement 5.3/5.4).

### extraction.py

```python
HEADER_SEARCH_ROW_LIMIT = 20

DEFAULT_ALIASES = {
    "id": ["id", "test case id", "tc id"],
    "title": ["title", "test case title", "name", "summary"],
    "steps": ["steps", "test steps", "procedure"],
    "expected": ["expected result", "expected results", "expected"],
}

@dataclass(frozen=True)
class ColumnMap:
    id_col: Optional[int]
    title_col: int
    steps_col: int
    expected_col: int
    header_row: int
    all_headers: dict  # column_index -> header text, for preserving extra columns

def find_header_row(rows, aliases) -> ColumnMap:
    """Scans the first HEADER_SEARCH_ROW_LIMIT rows for one that matches
    all four required columns. Raises HeaderNotFoundError, AmbiguousHeaderError
    as appropriate (Req 2.1, 2.5, 2.6)."""

def extract_test_cases(rows, column_map) -> list[TestCase]:
    """Builds TestCase records, skipping fully-blank rows (Req 7.1),
    resolving the cached value of formula cells (Req 7.5), and recording
    extra_cells for non-required columns in original order (Req 2.7)."""
```

`find_header_row` and `extract_test_cases` operate on plain row data (lists of cell values + a `formula?/cached value` indicator), not directly on `openpyxl` worksheet objects, so the header-detection and extraction logic can be unit/property tested without constructing real workbooks.

### optimize.py

```python
def classify(cases: list[TestCase]) -> OptimizationResult:
    """
    1. Partition cases into comparable (steps/expected non-blank) and
       exempt (blank content, Req 7.4) groups.
    2. Within the comparable group, find Duplicate_Case clusters by
       (normalize_text(steps_raw), normalize_text(expected_raw)) equality
       (Req 4.3); within each cluster retain the earliest source-order case
       and mark the rest REMOVED_DUPLICATE (Req 4.1).
    3. Among the surviving (non-removed-duplicate) comparable cases, compute
       the Overlapping_Case relation (Req 5.4/5.5) and resolve each
       contained case to its best container using "greatest item count,
       then first in source order" (Req 5.6), following chains transitively
       to a final retained ancestor (Req 5.7).
    4. Every case not removed or merged is RETAINED, mapped to itself
       (Req 6.4, 6.8, 7.4 exempt cases are always retained).
    5. Build `retained_order` preserving original source order (Req 7.6).
    """

def is_duplicate(a: TestCase, b: TestCase) -> bool:
    """Req 4.3/4.4: normalized steps AND normalized expected both equal."""

def overlap_relation(a: TestCase, b: TestCase) -> bool:
    """True if `a` is contained in `b`: same ordered step items,
    strict subset of expected-result items (Req 5.4/5.5)."""
```

`classify` is the core pure function and the primary target of property-based tests. It never touches `openpyxl` or the filesystem.

### discovery.py

```python
def discover_source_workbook(path_arg, cwd) -> str:
    """Req 1.1-1.6: resolves the source workbook path, or raises
    NoWorkbookFoundError / AmbiguousWorkbookError / SourceOpenError."""

def resolve_output_path(source_path, output_arg, overwrite) -> str:
    """Req 3.2-3.4: computes default '<base>_optimized.xlsx' naming,
    detects same-file conflicts (by resolved absolute path) and
    pre-existing-file conflicts, raising OutputConflictError as needed."""
```

### writer.py

```python
def build_mapping_rows(cases: list[TestCase], result: OptimizationResult) -> list[MappingRow]:
    """Req 6.2/6.3: one row per original case with original ID, original
    title, original row number, Disposition, Retained_Case ID, reason."""

def write_output_workbook(path, cases, result, column_map, extra_columns_order):
    """Req 2.7/9.1-9.3: writes Reduced_Suite_Sheet (original cell values,
    original column order, source order) and Mapping_Sheet. Verifies
    referential integrity (Req 6.5/6.6) and row-count invariants (Req 6.7)
    before writing; raises IntegrityError if violated."""
```

### cli.py

Parses arguments (`path`, `--sheet`, `--id-column`, `--title-column`, `--steps-column`, `--expected-column`, `--output`, `--overwrite`, `--dry-run`), orchestrates discovery → extraction → optimization → writer, prints the run summary (Req 8.1), honors `--dry-run` (Req 8.2), and maps every typed exception from `errors.py` to a specific non-zero exit code plus a user-facing message, exiting 0 on success (Req 8.3).

### errors.py

```python
class OptimizerError(Exception):
    exit_code: int = 1

class AmbiguousWorkbookError(OptimizerError): ...
class NoWorkbookFoundError(OptimizerError): ...
class SourceOpenError(OptimizerError): ...
class HeaderNotFoundError(OptimizerError): ...
class AmbiguousHeaderError(OptimizerError): ...
class OutputConflictError(OptimizerError): ...
class IntegrityError(OptimizerError): ...
```

Each error carries the data needed for the CLI layer to print the specific required message (candidate file names, missing/ambiguous column names, found headers, conflicting path, unmapped IDs, etc.).

## Data Models

```python
# Conceptual shape of a MappingRow (one per original TestCase)
MappingRow = {
    "original_id": str,
    "original_title": str,
    "original_row_number": int,
    "disposition": str,            # "retained" | "removed - duplicate" | "merged"
    "retained_case_id": str,
    "reason": str,
}
```

Identifiers used throughout the optimization and mapping layers are always the **effective identifier**: the ID_Column value when present and unique, or `f"row:{row_number}"` when the ID is blank (Req 7.2) or collides with another case's ID (Req 7.3). The original (possibly blank or colliding) ID value is preserved separately as `original_id` for the Mapping_Sheet, so disambiguation never loses the literal source value.

## Error Handling

| Condition | Exception | Exit behavior |
|---|---|---|
| Multiple `.xlsx` candidates, no path given | `AmbiguousWorkbookError` | List candidate names, exit non-zero, no output written |
| No `.xlsx` candidates, no path given | `NoWorkbookFoundError` | Report none found, exit non-zero |
| Path given but unreadable/not `.xlsx` | `SourceOpenError` | Report path + cause, exit non-zero |
| No header row found in first 20 rows | `HeaderNotFoundError` | Report missing columns + headers found, exit non-zero, no output written |
| Two headers match the same required column | `AmbiguousHeaderError` | Report ambiguous header names, exit non-zero, no output written |
| Output path == resolved source path | `OutputConflictError` | Report conflict, exit non-zero, no file written |
| Output file exists, no `--overwrite` | `OutputConflictError` | Report conflict, exit non-zero, existing file untouched |
| Mapping referential integrity check fails | `IntegrityError` | Report unmapped IDs, exit non-zero, no output written |

All error paths are checked **before** any write to the output path, and the source workbook is always opened read-only and never written to, so every error path (and every success path) preserves the source workbook byte-for-byte.

## Testing Strategy

**Unit tests** cover: CLI argument wiring and exit codes (Req 1.1, 1.3, 1.5, 8.3), the fixed default alias set (Req 2.3), Mapping_Sheet column schema (Req 6.3), and the "other sheets excluded from Reduced_Suite_Sheet" structural check (Req 9.3). These are concrete, non-universal scenarios best captured as examples.

**Property-based tests** (Hypothesis, ≥100 iterations each) cover the `normalize.py` and `optimize.py` pure logic, plus discovery/writer invariants, using generated `TestCase` lists, generated filename sets, and generated formatting variants for steps/expected text. Mocks are used for `openpyxl` workbook objects where file-system or workbook structure must vary (e.g., header row position, multi-sheet layouts) so iteration cost stays low.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Unique `.xlsx` discovery partitions directory contents correctly

For any set of file names in the current working directory, discovery with no path argument SHALL identify exactly the subset matching `*.xlsx` as candidates: when that subset has exactly one member, it SHALL be used as the Source_Workbook; when it has two or more, their names SHALL all be reported and the tool SHALL exit non-zero without writing an Output_Workbook.

**Validates: Requirements 1.2, 1.3, 1.4**

### Property 2: Invalid source path always fails cleanly

For any path argument that does not exist or whose content is not a valid `.xlsx` workbook, the tool SHALL report the path and failure cause and exit with a non-zero status code, without writing an Output_Workbook.

**Validates: Requirements 1.6**

### Property 3: Sheet selection honors an explicit sheet name

For any multi-sheet workbook and any valid sheet-name argument naming a sheet that contains a header row with all four required columns, the tool SHALL read Test_Cases from that named sheet and not from any other sheet.

**Validates: Requirements 1.7**

### Property 4: Default sheet selection picks the first qualifying sheet

For any multi-sheet workbook where no sheet-name argument is supplied, the tool SHALL read Test_Cases from the first sheet, in workbook order, that contains a header row matching all four required columns.

**Validates: Requirements 1.8**

### Property 5: Header detection is position- and whitespace/case-insensitive within the search window

For any header row placed at any row index from 1 up to 20, and for any header cell text that differs from a configured alias only by leading/trailing whitespace, internal whitespace repetition, or letter case, header detection SHALL locate that row and map each such cell to its corresponding required column.

**Validates: Requirements 2.1, 2.2**

### Property 6: Column overrides take priority over default aliases

For any override header name supplied for a required column, and any header row containing a cell matching that override (whether or not it also matches a default alias), header detection SHALL map that column using the override name.

**Validates: Requirements 2.4**

### Property 7: Missing required column always fails detection

For any header row that lacks a cell matching at least one required column's aliases (default or overridden), header detection SHALL report the missing column names and the headers found, and the tool SHALL exit non-zero without writing an Output_Workbook.

**Validates: Requirements 2.5**

### Property 8: Duplicate alias matches always fail detection

For any header row containing two or more cells that each match aliases of the same required column, header detection SHALL report the ambiguous header names and the tool SHALL exit non-zero without writing an Output_Workbook.

**Validates: Requirements 2.6**

### Property 9: Non-required columns are preserved verbatim and in order

For any Source_Workbook containing columns beyond the four required ones, every Retained_Case row in the Reduced_Suite_Sheet SHALL contain the same extra-column values, in the same column order, as the corresponding source row.

**Validates: Requirements 2.7**

### Property 10: Default output naming is a deterministic function of the source path

For any source file path, when no output path argument is supplied, the resolved output path SHALL equal the source directory joined with the source base name followed by `_optimized.xlsx`.

**Validates: Requirements 3.2**

### Property 11: Output path conflicting with the source is always rejected

For any source path and any output path argument that resolves to the same file as the Source_Workbook, the tool SHALL report the conflict and exit non-zero without writing any file.

**Validates: Requirements 3.3**

### Property 12: Pre-existing output file is never modified without `--overwrite`

For any pre-existing file at the resolved output path and any run without an overwrite argument, the tool SHALL report the conflict, exit non-zero, and leave that file's bytes unchanged.

**Validates: Requirements 3.4**

### Property 13: The source workbook is never altered by a run

For any Source_Workbook and any CLI arguments (whether the run succeeds, fails, or is a dry run), the bytes of the Source_Workbook after the run SHALL be identical to its bytes before the run.

**Validates: Requirements 3.1, 3.5**

### Property 14: Duplicate classification depends only on normalized steps and expected result

For any two Test_Cases, changing only their ID_Column or Title_Column values SHALL NOT change whether they are classified as Duplicate_Cases; two Test_Cases SHALL be classified as duplicates if and only if the Normalized_Text of their Steps_Column values are equal and the Normalized_Text of their Expected_Result_Column values are equal.

**Validates: Requirements 4.3, 4.4**

### Property 15: Duplicate clusters retain exactly the earliest case

For any list of Test_Cases containing a cluster of two or more mutual Duplicate_Cases, the optimizer SHALL retain exactly the one that appears first in source order and SHALL assign every other member of the cluster the Disposition "removed - duplicate" with that retained case's identifier as Retained_Case ID and a reason stating that steps and expected result match after normalization.

**Validates: Requirements 4.1, 4.2**

### Property 16: Item splitting is invariant across equivalent formatting

For any ordered list of text items, formatting them into a single string using line breaks, numbered-list prefixes, or bullet prefixes SHALL produce the same item list (via `split_items` followed by `normalize_text`) regardless of which of the three formatting styles was used.

**Validates: Requirements 5.3**

### Property 17: Overlap classification matches the subset-with-same-order definition

For any two Test_Cases, the optimizer SHALL classify one as an Overlapping_Case of the other if and only if their split, normalized step items are identical and in the same order, and the contained case's split, normalized expected-result items form a strict subset of the containing case's expected-result items; if the step items differ in order, both SHALL be retained regardless of expected-result overlap.

**Validates: Requirements 5.4, 5.5**

### Property 18: Merge records point to a correctly-selected container with a valid disposition

For any Test_Case merged into a container, the Mapping_Sheet row for the merged case SHALL have Disposition "merged", a Retained_Case ID equal to that container's identifier, and a reason naming the checks covered by the container; when multiple valid containers exist, the selected container SHALL be the one with the greatest item count, breaking ties by earliest source order.

**Validates: Requirements 5.2, 5.6**

### Property 19: Transitive containment resolves to the final retained ancestor

For any chain of Test_Cases where each is contained in the next, every case in the chain except the final one SHALL map, directly or transitively, to the single Test_Case at the end of the chain as its Retained_Case ID.

**Validates: Requirements 5.7**

### Property 20: Retained case text is never altered

For any Retained_Case (whether retained standalone or as a merge container), its title, steps, and expected-result text in the Reduced_Suite_Sheet SHALL be identical to its text in the Source_Workbook.

**Validates: Requirements 5.8, 9.1**

### Property 21: Every original case is accounted for exactly once

For any processed suite, every original Test_Case SHALL appear in exactly one row of the Mapping_Sheet with exactly one Disposition; the number of Mapping_Sheet rows SHALL equal the number of original Test_Cases; and the count of Retained_Cases plus removed Test_Cases plus merged Test_Cases SHALL equal the number of original Test_Cases.

**Validates: Requirements 6.1, 6.2, 6.7**

### Property 22: Standalone retained cases map to themselves

For any Test_Case that is neither a Duplicate_Case nor an Overlapping_Case of any other Test_Case in the suite, the optimizer SHALL assign it the Disposition "retained" with its own identifier as the Retained_Case ID, and it SHALL appear in the Reduced_Suite_Sheet.

**Validates: Requirements 6.4, 6.8**

### Property 23: Every non-retained case maps to a real retained row

For any processed suite, every Test_Case with Disposition "removed - duplicate" or "merged" SHALL have a Retained_Case ID that identifies a Test_Case present in the Reduced_Suite_Sheet.

**Validates: Requirements 6.5**

### Property 24: Fully blank rows are invisible to the output

For any sheet containing rows below the header where every cell is empty, those rows SHALL NOT appear in the Reduced_Suite_Sheet or the Mapping_Sheet, and the classification and ordering of the remaining Test_Cases SHALL be unaffected by their presence or position.

**Validates: Requirements 7.1**

### Property 25: Blank-ID cases are retained and identified by row number

For any Test_Case whose ID_Column value is empty, the optimizer SHALL retain it (subject to normal duplicate/overlap rules among cases that do have comparable content), record its source row number as its identifier in the Mapping_Sheet, and emit a warning.

**Validates: Requirements 7.2**

### Property 26: Colliding non-empty IDs are disambiguated by row number

For any two Test_Cases sharing the same non-empty ID_Column value, the optimizer SHALL treat them as distinct Test_Cases identified by ID combined with row number, process each independently under the normal classification rules, and emit a warning.

**Validates: Requirements 7.3**

### Property 27: Blank-content cases are exempt from duplicate and overlap comparison

For any Test_Case whose Steps_Column and Expected_Result_Column are both empty, the optimizer SHALL retain it and SHALL NOT classify it as a Duplicate_Case or Overlapping_Case of any other Test_Case, regardless of what other Test_Cases exist in the suite.

**Validates: Requirements 7.4**

### Property 28: Formula cells compare equal to literal cells with the same cached value

For any Test_Case field expressed as a formula with a cached value, classification SHALL treat it identically to a Test_Case field expressed as a literal equal to that cached value.

**Validates: Requirements 7.5**

### Property 29: Retained-case output order matches source order

For any processed suite, the Retained_Cases SHALL appear in the Reduced_Suite_Sheet in the same relative order they had in the Source_Workbook.

**Validates: Requirements 7.6**

### Property 30: Printed summary counts match the actual classification

For any processed suite, the printed original count, Retained_Case count, removed-duplicate count, and merged count SHALL equal the corresponding counts in the computed `OptimizationResult`, and the printed path SHALL equal the resolved Output_Workbook path.

**Validates: Requirements 8.1**

### Property 31: Dry run never writes a file

For any CLI invocation with the dry-run argument supplied, regardless of the suite's content or size, the tool SHALL print the run summary and SHALL NOT create or modify any file at the resolved output path.

**Validates: Requirements 8.2**

### Property 32: Output never contains fabricated cases

For any processed suite, every row in the Reduced_Suite_Sheet SHALL correspond to exactly one original Test_Case from the Source_Workbook; no row SHALL be present that does not trace back to an original source row.

**Validates: Requirements 9.2**

## Property Reflection

The initial prework identified several properties that overlapped or were strictly implied by a more general property; these were consolidated before finalizing the list above:

- Requirements 6.1, 6.2, and 6.7 (one disposition per case, one mapping row per case, and the row/count arithmetic invariant) all describe the same coverage-accounting invariant and were merged into **Property 21**.
- Requirements 4.3 and 4.4 (duplicate classification depends on normalized steps/expected, and identical-steps-different-expected is non-duplicate) are two directions of the same "duplicate iff normalized equality" statement and were merged into **Property 14**.
- Requirements 5.4 and 5.5 (subset-with-same-order implies overlap; order mismatch implies no merge) are the positive and negative cases of one containment definition and were merged into **Property 17**.
- Requirement 5.8 and 9.1 (containing case text unchanged; all retained case text unchanged) are the general case and a special case of the same "no text alteration on output" invariant, merged into **Property 20**.
- Requirement 2.1 (header search window) and 2.2 (alias normalization matching) are both part of a single header-detection behavior and were merged into **Property 5**.
- Requirement 1.2 and 1.3 (searching the directory, and using the sole match) describe one discovery pipeline together with 1.4 (multiple matches) and were merged into **Property 1** as a single partition-based property covering zero/one/many outcomes for the "no path argument" path (the zero-match case remains distinct per Requirement 1.5, which is example-based due to being a single fixed scenario).
- Requirement 6.6 (reporting when the internal referential-integrity check fails) describes a defensive internal consistency check that is implied to never trigger if Property 23 holds; it is retained only as a targeted unit test with a deliberately corrupted in-memory result, not as an independent generated property, since it cannot be reached through normal classification inputs.

No property was dropped outright; each remaining property validates requirements not fully covered by any other property in the list.
