# Design Document

## Overview

`palindrome.py` is a single, dependency-free Python module placed in the workspace root. It provides:

1. A pure function, `is_palindrome(text: str) -> bool`, that determines whether a string is a palindrome after normalizing away case, whitespace, and punctuation.
2. A CLI entry point (executed via `python palindrome.py <args...>`) that joins its arguments into a single phrase, checks it, prints a human-readable result, and exits with a status code reflecting the outcome.

The design keeps normalization, the palindrome check, and the CLI concerns in separate functions so the core logic is trivially unit- and property-testable independent of `sys.argv`/`sys.exit`/`print`.

## Architecture

The module is organized as three layers, each a thin function on top of the last:

```mermaid
graph TD
    A[CLI entry point: main] --> B[is_palindrome]
    B --> C[_normalize]
    A -->|sys.argv, print, sys.exit| D[OS / Shell]
```

- **`_normalize`**: Pure string transformation. No I/O, no side effects.
- **`is_palindrome`**: Pure predicate built on `_normalize`. No I/O, no side effects. This is the public API intended for reuse by other programs importing the module.
- **`main`**: Impure glue. Reads `sys.argv`, calls `is_palindrome`, writes to `stdout`/`stderr`, and calls `sys.exit` with the appropriate code. Kept minimal so it needs no property tests — only example-based/integration tests.

Running the file as a script (`if __name__ == "__main__":`) calls `main(sys.argv[1:])`.

## Components and Interfaces

### `_normalize(text: str) -> str`

- Input: a `str`.
- Behavior: filters `text` to characters where `ch.isalnum()` is `True`, then applies `str.casefold()` to the filtered result (casefold is used instead of `lower()` because it is the normalization the Glossary specifies and it is strictly more correct for Unicode case-insensitive comparison).
- Output: the Normalized_Text as defined in the Glossary.
- This function is private (underscore-prefixed) since it is an implementation detail of `is_palindrome`, not part of the documented public API.

### `is_palindrome(text: str) -> bool`

- Input: `text`, intended to be a `str`.
- Validation: if `type(text)` is not `str` (checked via `isinstance(text, str)`), raise `TypeError(f"is_palindrome expected str, got {type(text).__name__}")`. This satisfies Requirement 3.1 — the message names the received type.
- Behavior: computes `normalized = _normalize(text)` and returns `normalized == normalized[::-1]`.
- This is the public API of the module.

### `main(argv: list[str]) -> int`

- Input: `argv`, the argument list (excluding the program name), e.g. `sys.argv[1:]`.
- Behavior:
  - If `argv` is empty: write a usage message to `sys.stderr` and return `2`.
  - Otherwise: join `argv` with single spaces (`" ".join(argv)`), call `is_palindrome` on the joined text, print `"Palindrome"` to `sys.stdout` if the result is `True` or `"Not a palindrome"` if `False`, and return `0` if `True` or `1` if `False`.
- Returning an `int` instead of calling `sys.exit` directly keeps `main` testable; the `if __name__ == "__main__":` guard is the only place that calls `sys.exit(main(sys.argv[1:]))`.

## Data Models

No persistent or structured data models are needed. The module operates on these ephemeral in-memory values:

| Name | Type | Description |
|---|---|---|
| `text` | `str` | Raw input text supplied to `is_palindrome`. |
| `normalized` | `str` | Output of `_normalize`; contains only lowercase (casefolded) alphanumeric characters from `text`, in original relative order. |
| `argv` | `list[str]` | CLI arguments excluding the program name. |
| exit code | `int` | One of `0` (palindrome), `1` (not a palindrome), `2` (usage error — no arguments). |

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Constructed palindromes are detected as palindromes

For any string `s`, if `text` is built by mirroring `s` (e.g. `s + reverse(s)`, or `s + middle_char + reverse(s)`) and then optionally interleaved with arbitrary whitespace/punctuation noise and arbitrary case changes, `is_palindrome(text)` SHALL return `True`.

**Validates: Requirements 1.1**

### Property 2: Constructed non-palindromes are detected as non-palindromes

For any string `text` whose Normalized_Text has length at least 2 and is constructed so its first and last normalized characters differ, `is_palindrome(text)` SHALL return `False`.

**Validates: Requirements 1.2**

### Property 3: Empty normalized text is a palindrome

For any string composed entirely of non-alphanumeric characters (including the empty string), `is_palindrome(text)` SHALL return `True`.

**Validates: Requirements 1.3**

### Property 4: Single-character normalized text is a palindrome

For any string `text` whose Normalized_Text consists of exactly one character, `is_palindrome(text)` SHALL return `True`.

**Validates: Requirements 1.4**

### Property 5: Normalization produces only lowercase alphanumeric characters

For any string `text`, every character in the result of `_normalize(text)` SHALL be alphanumeric and SHALL be equal to its own `casefold()`, and `_normalize(_normalize(text))` SHALL equal `_normalize(text)`.

**Validates: Requirements 2.1**

### Property 6: Case changes do not affect the palindrome result

For any string `text` and any variant produced by changing the letter case of any subset of its characters, `is_palindrome(text)` SHALL equal `is_palindrome(variant)`.

**Validates: Requirements 2.2**

### Property 7: Non-alphanumeric changes do not affect the palindrome result

For any string `text` and any variant produced by inserting, removing, or altering only whitespace/punctuation (non-alphanumeric) characters, `is_palindrome(text)` SHALL equal `is_palindrome(variant)`.

**Validates: Requirements 2.3**

### Property 8: Non-string input always raises a descriptive TypeError

For any value `v` that is not an instance of `str`, calling `is_palindrome(v)` SHALL raise `TypeError`, and the exception message SHALL contain `type(v).__name__`.

**Validates: Requirements 3.1**

### Property 9: CLI result is a deterministic function of the joined arguments

For any non-empty list of argument strings `argv`, calling `main(argv)` SHALL print `"Palindrome"` to standard output and return `0` if `is_palindrome(" ".join(argv))` is `True`, and SHALL print `"Not a palindrome"` to standard output and return `1` otherwise.

**Validates: Requirements 4.1, 4.2, 4.3**

## Error Handling

| Condition | Detection | Handling |
|---|---|---|
| `is_palindrome` called with a non-`str` argument | `isinstance(text, str)` check at the top of `is_palindrome` | Raise `TypeError(f"is_palindrome expected str, got {type(text).__name__}")` immediately; no partial computation is attempted. |
| CLI invoked with no arguments (`argv == []`) | `main` checks `if not argv:` before doing any work | Write a usage message (e.g. `Usage: python palindrome.py <text...>`) to `sys.stderr` and return `2` without calling `is_palindrome`. |
| CLI invoked with arguments that, once joined, form the empty/whitespace-only string (e.g. `python palindrome.py " "`) | Not a distinct error — `argv` is non-empty, so `main` proceeds normally | `is_palindrome` returns `True` (empty Normalized_Text per Property 3); CLI prints `"Palindrome"` and returns `0`. This is correct behavior, not an error. |

No other error conditions exist: `_normalize` cannot raise for any `str` input (string methods `isalnum`/`casefold` are total over all `str` values), and `main` only raises if `is_palindrome` raises, which cannot happen once `main` always passes a `str` (the result of `" ".join(argv)`, which is always a `str` when `argv` is a list of `str`).

## Testing Strategy

**Dual testing approach**: unit tests cover specific examples, boundaries, and the CLI's no-argument error path; property tests cover the nine universal properties above across randomized input.

**Property-based testing library**: [Hypothesis](https://hypothesis.readthedocs.io/) (Python). Each property is implemented as a single Hypothesis test (`@given(...)`), configured for a minimum of 100 examples per property (`@settings(max_examples=100)` or Hypothesis's default, whichever is explicitly set to be at least 100). Each test is tagged with a comment referencing its design property, in the format:

`# Feature: palindrome, Property {number}: {property text}`

Planned property tests (one Hypothesis test per property, mapping 1:1 to the Correctness Properties above):

1. `test_constructed_palindromes_are_palindromes` — builds mirrored strings with injected case/punctuation noise, asserts `is_palindrome` returns `True`.
2. `test_constructed_non_palindromes_are_rejected` — builds strings with deliberately mismatched first/last normalized characters, asserts `is_palindrome` returns `False`.
3. `test_empty_normalized_text_is_palindrome` — generates strings of only non-alphanumeric characters, asserts `is_palindrome` returns `True`.
4. `test_single_char_normalized_text_is_palindrome` — generates a single alphanumeric character plus non-alphanumeric padding, asserts `is_palindrome` returns `True`.
5. `test_normalize_output_shape_and_idempotence` — asserts every character of `_normalize(text)` is alphanumeric and casefold-stable, and that `_normalize` is idempotent.
6. `test_case_changes_preserve_result` — generates a string and a randomly case-flipped variant, asserts equal `is_palindrome` results.
7. `test_punctuation_whitespace_changes_preserve_result` — generates a string and a variant with inserted/altered non-alphanumeric characters, asserts equal `is_palindrome` results.
8. `test_non_str_input_raises_typeerror` — generates values of varied non-`str` types (int, float, list, dict, `None`, bytes, custom objects), asserts `TypeError` is raised with the type name in the message.
9. `test_cli_result_matches_joined_text` — generates non-empty lists of argument strings, calls `main` with captured stdout, asserts printed output and return code match `is_palindrome(" ".join(argv))`.

**Unit tests** (example-based, kept minimal since properties cover the input space):

- `is_palindrome("A man, a plan, a canal: Panama")` returns `True` (the canonical example from Requirement 2's user story).
- `is_palindrome("hello")` returns `False`.
- `is_palindrome("")` returns `True` and `is_palindrome("a")` returns `True` (literal boundary examples, alongside Properties 3 and 4).
- `is_palindrome(123)` raises `TypeError` with `"int"` in the message (literal example alongside Property 8).
- `main([])` writes a usage message to `sys.stderr` and returns `2` (Requirement 4.4 — no input variation, so example-based only).
- `main(["racecar"])` and `main(["hello", "world"])` as smoke-level integration checks of argument joining, stdout content, and return codes for concrete inputs.

**Out of scope for PBT**: the no-argument CLI usage path (Requirement 4.4) has no meaningful input variation and is covered solely by a unit test.
