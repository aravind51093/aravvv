# Implementation Plan: Test Case Optimization

## Overview

Implement the `test_case_optimizer` Python package (openpyxl, argparse) bottom-up: shared models and errors, then pure normalization and optimization logic, then discovery, extraction, writer, and finally the CLI that wires everything together. Tests use pytest and Hypothesis. Property tests are optional sub-tasks placed right after the code they validate.

## Tasks

- [x] 1. Set up project structure and core types
  - [x] 1.1 Create package skeleton, models, and errors
    - Create `test_case_optimizer/` with `__init__.py`, `models.py`, `errors.py`, and an empty `tests/` directory
    - Define `DispositionKind`, `TestCase`, `Disposition`, `OptimizationResult`, and `MappingRow` in `models.py`
    - Define `OptimizerError` (with `exit_code`) and the typed subclasses listed in the design in `errors.py`, each carrying the data needed for its message
    - Add dependency declarations for `openpyxl`, `pytest`, and `hypothesis` (e.g. `requirements.txt`)
    - _Requirements: 6.3, 7.2, 7.3, 8.3_

- [ ] 2. Implement text normalization
  - [ ] 2.1 Implement `normalize.py`
    - `normalize_text`: trim, collapse whitespace runs, lowercase
    - `split_items`: split by line breaks, numbered prefixes (`1.`, `2)`), and bullet prefixes (`-`, `*`, `•`), returning normalized items
    - _Requirements: 4.3, 5.3_

  - [ ]* 2.2 Write property test for item splitting
    - **Property 16: Item splitting is invariant across equivalent formatting**
    - **Validates: Requirements 5.3**
    - File: `tests/test_normalize.py`

- [ ] 3. Implement workbook discovery and output path resolution
  - [ ] 3.1 Implement `discovery.py`
    - `discover_source_workbook(path_arg, cwd)`: explicit path, single `*.xlsx` in cwd, ambiguous and none-found errors, unreadable path error
    - `resolve_output_path(source_path, output_arg, overwrite)`: default `<base>_optimized.xlsx` naming, same-file conflict, existing-file conflict
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 3.2, 3.3, 3.4_

  - [ ]* 3.2 Write property test for `.xlsx` candidate partitioning
    - **Property 1: Unique `.xlsx` discovery partitions directory contents correctly**
    - **Validates: Requirements 1.2, 1.3, 1.4**
    - File: `tests/test_discovery_properties.py`

  - [ ]* 3.3 Write property test for invalid source paths
    - **Property 2: Invalid source path always fails cleanly**
    - **Validates: Requirements 1.6**
    - File: `tests/test_discovery_properties.py`

  - [ ]* 3.4 Write property test for default output naming
    - **Property 10: Default output naming is a deterministic function of the source path**
    - **Validates: Requirements 3.2**
    - File: `tests/test_discovery_properties.py`

  - [ ]* 3.5 Write property test for source/output conflict
    - **Property 11: Output path conflicting with the source is always rejected**
    - **Validates: Requirements 3.3**
    - File: `tests/test_discovery_properties.py`

  - [ ]* 3.6 Write property test for existing output file
    - **Property 12: Pre-existing output file is never modified without `--overwrite`**
    - **Validates: Requirements 3.4**
    - File: `tests/test_discovery_properties.py`

- [ ] 4. Implement extraction
  - [ ] 4.1 Implement header detection in `extraction.py`
    - `DEFAULT_ALIASES`, `ColumnMap`, and `find_header_row` scanning the first 20 rows
    - Alias matching by Normalized_Text, column-name overrides, `HeaderNotFoundError` (missing columns plus headers found), `AmbiguousHeaderError`
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [ ] 4.2 Implement `extract_test_cases`
    - Skip fully blank rows, use cached values for formula cells, record `extra_cells` in original column order
    - Assign effective identifiers (`row:N` for blank IDs, ID plus row number for colliding IDs), keep the original ID value, and emit warnings
    - Set `is_blank_content` when steps and expected result are both empty
    - _Requirements: 2.7, 7.1, 7.2, 7.3, 7.4, 7.5_

  - [ ] 4.3 Implement sheet selection and read-only workbook loading
    - Open the Source_Workbook with `openpyxl` `read_only=True`
    - Use the `--sheet` name when given, otherwise the first sheet with a qualifying header row
    - _Requirements: 1.7, 1.8, 3.1_

  - [ ]* 4.4 Write property test for explicit sheet selection
    - **Property 3: Sheet selection honors an explicit sheet name**
    - **Validates: Requirements 1.7**
    - File: `tests/test_header_properties.py`

  - [ ]* 4.5 Write property test for default sheet selection
    - **Property 4: Default sheet selection picks the first qualifying sheet**
    - **Validates: Requirements 1.8**
    - File: `tests/test_header_properties.py`

  - [ ]* 4.6 Write property test for header detection
    - **Property 5: Header detection is position- and whitespace/case-insensitive within the search window**
    - **Validates: Requirements 2.1, 2.2**
    - File: `tests/test_header_properties.py`

  - [ ]* 4.7 Write property test for column overrides
    - **Property 6: Column overrides take priority over default aliases**
    - **Validates: Requirements 2.4**
    - File: `tests/test_header_properties.py`

  - [ ]* 4.8 Write property test for missing required columns
    - **Property 7: Missing required column always fails detection**
    - **Validates: Requirements 2.5**
    - File: `tests/test_header_properties.py`

  - [ ]* 4.9 Write property test for ambiguous headers
    - **Property 8: Duplicate alias matches always fail detection**
    - **Validates: Requirements 2.6**
    - File: `tests/test_header_properties.py`

  - [ ]* 4.10 Write property test for blank rows
    - **Property 24: Fully blank rows are invisible to the output**
    - **Validates: Requirements 7.1**
    - File: `tests/test_extraction_properties.py`

  - [ ]* 4.11 Write property test for blank IDs
    - **Property 25: Blank-ID cases are retained and identified by row number**
    - **Validates: Requirements 7.2**
    - File: `tests/test_extraction_properties.py`

  - [ ]* 4.12 Write property test for colliding IDs
    - **Property 26: Colliding non-empty IDs are disambiguated by row number**
    - **Validates: Requirements 7.3**
    - File: `tests/test_extraction_properties.py`

  - [ ]* 4.13 Write property test for formula cells
    - **Property 28: Formula cells compare equal to literal cells with the same cached value**
    - **Validates: Requirements 7.5**
    - File: `tests/test_extraction_properties.py`

  - [ ]* 4.14 Write unit tests for extraction
    - Default alias set contains every alias listed in Requirement 2.3
    - Header row at row 21 is not found
    - _Requirements: 2.1, 2.3_
    - File: `tests/test_extraction.py`

- [ ] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 6. Implement the optimization engine
  - [ ] 6.1 Implement duplicate detection and `classify` skeleton in `optimize.py`
    - `is_duplicate` on normalized steps and expected result, ignoring ID and title
    - `classify`: exempt blank-content cases, cluster duplicates, retain earliest, record "removed - duplicate" with the required reason, build `retained_order` in source order
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 6.1, 6.4, 6.8, 7.4, 7.6_

  - [ ] 6.2 Implement overlap detection and merge resolution
    - `overlap_relation`: same ordered step items and strict subset of expected-result items
    - Choose the container with the most items, ties broken by source order; resolve chains transitively to the final retained case
    - Record "merged" with a reason naming the covered steps and checks; leave the container text unchanged
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8_

  - [ ]* 6.3 Write property test for duplicate classification
    - **Property 14: Duplicate classification depends only on normalized steps and expected result**
    - **Validates: Requirements 4.3, 4.4**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.4 Write property test for duplicate clusters
    - **Property 15: Duplicate clusters retain exactly the earliest case**
    - **Validates: Requirements 4.1, 4.2**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.5 Write property test for overlap classification
    - **Property 17: Overlap classification matches the subset-with-same-order definition**
    - **Validates: Requirements 5.4, 5.5**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.6 Write property test for container selection
    - **Property 18: Merge records point to a correctly-selected container with a valid disposition**
    - **Validates: Requirements 5.2, 5.6**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.7 Write property test for transitive containment
    - **Property 19: Transitive containment resolves to the final retained ancestor**
    - **Validates: Requirements 5.7**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.8 Write property test for standalone cases
    - **Property 22: Standalone retained cases map to themselves**
    - **Validates: Requirements 6.4, 6.8**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.9 Write property test for blank-content cases
    - **Property 27: Blank-content cases are exempt from duplicate and overlap comparison**
    - **Validates: Requirements 7.4**
    - File: `tests/test_optimize_properties.py`

  - [ ]* 6.10 Write property test for retained order
    - **Property 29: Retained-case output order matches source order**
    - **Validates: Requirements 7.6**
    - File: `tests/test_optimize_properties.py`

- [ ] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 8. Implement the workbook writer
  - [ ] 8.1 Implement `build_mapping_rows` and integrity verification in `writer.py`
    - One `MappingRow` per original case with original ID, original title, original row number, Disposition, Retained_Case ID, reason
    - Verify every removed or merged case maps to a retained case, and that row counts and the retained plus removed plus merged count equal the original count; raise `IntegrityError` listing unmapped IDs
    - _Requirements: 6.1, 6.2, 6.3, 6.5, 6.6, 6.7_

  - [ ] 8.2 Implement `write_output_workbook`
    - Write the Reduced_Suite_Sheet with original values, original column order (including extra columns), and source order
    - Write the Mapping_Sheet; include no other source sheets and no new cases
    - Run integrity checks before any file is created
    - _Requirements: 2.7, 5.8, 9.1, 9.2, 9.3_

  - [ ]* 8.3 Write property test for extra column preservation
    - **Property 9: Non-required columns are preserved verbatim and in order**
    - **Validates: Requirements 2.7**
    - File: `tests/test_writer_properties.py`

  - [ ]* 8.4 Write property test for unaltered retained text
    - **Property 20: Retained case text is never altered**
    - **Validates: Requirements 5.8, 9.1**
    - File: `tests/test_writer_properties.py`

  - [ ]* 8.5 Write property test for full accounting
    - **Property 21: Every original case is accounted for exactly once**
    - **Validates: Requirements 6.1, 6.2, 6.7**
    - File: `tests/test_writer_properties.py`

  - [ ]* 8.6 Write property test for mapping referential integrity
    - **Property 23: Every non-retained case maps to a real retained row**
    - **Validates: Requirements 6.5**
    - File: `tests/test_writer_properties.py`

  - [ ]* 8.7 Write property test for no fabricated cases
    - **Property 32: Output never contains fabricated cases**
    - **Validates: Requirements 9.2**
    - File: `tests/test_writer_properties.py`

  - [ ]* 8.8 Write unit tests for the writer
    - Mapping_Sheet column schema
    - Deliberately corrupted result raises `IntegrityError` listing unmapped IDs and writes no file
    - Other source sheets are absent from the output suite sheet
    - _Requirements: 6.3, 6.6, 9.3_
    - File: `tests/test_writer.py`

- [ ] 9. Implement the CLI and wire everything together
  - [ ] 9.1 Implement `cli.py`
    - Arguments: `path`, `--sheet`, `--id-column`, `--title-column`, `--steps-column`, `--expected-column`, `--output`, `--overwrite`, `--dry-run`
    - Orchestrate discovery, extraction, `classify`, and writer; print warnings and the run summary (original, retained, removed duplicate, merged counts, output path)
    - `--dry-run` prints the summary and writes nothing; map `OptimizerError` subclasses to non-zero exit codes; exit 0 on success
    - Add a `__main__.py` entry point so `python -m test_case_optimizer` works
    - _Requirements: 1.1, 1.4, 1.5, 1.6, 2.4, 3.1, 8.1, 8.2, 8.3_

  - [ ]* 9.2 Write property test for source immutability
    - **Property 13: The source workbook is never altered by a run**
    - **Validates: Requirements 3.1, 3.5**
    - File: `tests/test_cli_properties.py`

  - [ ]* 9.3 Write property test for summary counts
    - **Property 30: Printed summary counts match the actual classification**
    - **Validates: Requirements 8.1**
    - File: `tests/test_cli_properties.py`

  - [ ]* 9.4 Write property test for dry run
    - **Property 31: Dry run never writes a file**
    - **Validates: Requirements 8.2**
    - File: `tests/test_cli_properties.py`

  - [ ]* 9.5 Write unit tests for the CLI
    - Single workbook found in cwd is used (1.3); no workbook found exits non-zero (1.5); successful run exits 0 (8.3)
    - End-to-end run on a small fixture workbook produces the expected output and mapping sheets
    - _Requirements: 1.3, 1.5, 8.3_
    - File: `tests/test_cli.py`

- [ ] 10. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Property tests validate the universal correctness properties from the design; unit tests cover fixed examples and edge cases
- Property tests that share a test file are placed in separate waves to avoid write conflicts

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["2.1", "3.1"] },
    { "id": 2, "tasks": ["2.2", "3.2", "4.1", "6.1"] },
    { "id": 3, "tasks": ["3.3", "4.2", "6.2", "8.1"] },
    { "id": 4, "tasks": ["3.4", "4.3", "6.3", "8.2"] },
    { "id": 5, "tasks": ["3.5", "4.4", "4.10", "4.14", "6.4", "8.3", "9.1"] },
    { "id": 6, "tasks": ["3.6", "4.5", "4.11", "6.5", "8.4", "9.2"] },
    { "id": 7, "tasks": ["4.6", "4.12", "6.6", "8.5", "9.3"] },
    { "id": 8, "tasks": ["4.7", "4.13", "6.7", "8.6", "9.4"] },
    { "id": 9, "tasks": ["4.8", "6.8", "8.7", "9.5"] },
    { "id": 10, "tasks": ["4.9", "6.9", "8.8"] },
    { "id": 11, "tasks": ["6.10"] }
  ]
}
```
