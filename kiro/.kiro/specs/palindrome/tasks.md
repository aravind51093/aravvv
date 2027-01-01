# Implementation Plan: Palindrome Checker

## Overview

Implement `palindrome.py` in the workspace root as a single dependency-free Python module. Build the pure logic first (`_normalize`, `is_palindrome`), then the CLI (`main` and the `__main__` guard). Tests live in `test_palindrome.py` in the workspace root and use `pytest` with `hypothesis` (each property test runs at least 100 examples and carries a comment `# Feature: palindrome, Property N: ...`).

## Tasks

- [x] 1. Implement core palindrome logic
  - [x] 1.1 Create `palindrome.py` with `_normalize` and `is_palindrome`
    - `_normalize(text)` keeps characters where `ch.isalnum()` is true, then applies `str.casefold()`
    - `is_palindrome(text)` raises `TypeError(f"is_palindrome expected str, got {type(text).__name__}")` when `text` is not a `str`, otherwise returns `normalized == normalized[::-1]`
    - Add type hints and short docstrings
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 3.1_

  - [ ]* 1.2 Write property test for constructed palindromes
    - Create `test_palindrome.py` with the Hypothesis imports and `max_examples=100` settings
    - **Property 1: Constructed palindromes are detected as palindromes**
    - **Validates: Requirements 1.1**

  - [ ]* 1.3 Write property test for constructed non-palindromes
    - **Property 2: Constructed non-palindromes are detected as non-palindromes**
    - **Validates: Requirements 1.2**

  - [ ]* 1.4 Write property test for empty normalized text
    - **Property 3: Empty normalized text is a palindrome**
    - **Validates: Requirements 1.3**

  - [ ]* 1.5 Write property test for single-character normalized text
    - **Property 4: Single-character normalized text is a palindrome**
    - **Validates: Requirements 1.4**

  - [ ]* 1.6 Write property test for normalization shape and idempotence
    - **Property 5: Normalization produces only lowercase alphanumeric characters**
    - **Validates: Requirements 2.1**

  - [ ]* 1.7 Write property test for case invariance
    - **Property 6: Case changes do not affect the palindrome result**
    - **Validates: Requirements 2.2**

  - [ ]* 1.8 Write property test for whitespace/punctuation invariance
    - **Property 7: Non-alphanumeric changes do not affect the palindrome result**
    - **Validates: Requirements 2.3**

  - [ ]* 1.9 Write property test for non-string input
    - **Property 8: Non-string input always raises a descriptive TypeError**
    - **Validates: Requirements 3.1**

  - [ ]* 1.10 Write unit tests for `is_palindrome`
    - `"A man, a plan, a canal: Panama"` is `True`; `"hello"` is `False`
    - `""` and `"a"` are `True`
    - `is_palindrome(123)` raises `TypeError` with `"int"` in the message
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 3.1_

- [~] 2. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 3. Implement the command-line interface
  - [x] 3.1 Add `main(argv)` and the `__main__` guard to `palindrome.py`
    - If `argv` is empty, write `Usage: python palindrome.py <text...>` to `sys.stderr` and return `2`
    - Otherwise join `argv` with single spaces, call `is_palindrome`, print `Palindrome` or `Not a palindrome` to stdout, and return `0` or `1`
    - Add `if __name__ == "__main__": sys.exit(main(sys.argv[1:]))`
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

  - [ ]* 3.2 Write property test for CLI result
    - Capture stdout with `capsys` or `contextlib.redirect_stdout`
    - **Property 9: CLI result is a deterministic function of the joined arguments**
    - **Validates: Requirements 4.1, 4.2, 4.3**

  - [ ]* 3.3 Write unit tests for `main`
    - `main([])` writes a usage message to stderr and returns `2`
    - `main(["racecar"])` prints `Palindrome` and returns `0`
    - `main(["hello", "world"])` prints `Not a palindrome` and returns `1`
    - Run `python palindrome.py` via `subprocess` to confirm exit codes 0, 1, and 2 through the `__main__` guard
    - _Requirements: 4.1, 4.2, 4.3, 4.4_

- [~] 4. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties; unit tests validate specific examples and edge cases
- Install test dependencies with `pip install pytest hypothesis` if they are missing

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["3.1", "1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4"] },
    { "id": 4, "tasks": ["1.5"] },
    { "id": 5, "tasks": ["1.6"] },
    { "id": 6, "tasks": ["1.7"] },
    { "id": 7, "tasks": ["1.8"] },
    { "id": 8, "tasks": ["1.9"] },
    { "id": 9, "tasks": ["1.10"] },
    { "id": 10, "tasks": ["3.2"] },
    { "id": 11, "tasks": ["3.3"] }
  ]
}
```
