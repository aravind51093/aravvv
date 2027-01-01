# Requirements Document

## Introduction

A Python palindrome checker, implemented as a single module `palindrome.py` in the workspace root (alongside `primes.py`). The module exposes a function that determines whether a text is a palindrome, ignoring case, whitespace, and punctuation, and provides a command-line entry point for checking text supplied by the user.

## Glossary

- **Palindrome_Checker**: The Python module `palindrome.py` that determines whether text is a palindrome.
- **Text**: A Python `str` supplied to the Palindrome_Checker.
- **Normalized_Text**: The Text after removing every character that is not alphanumeric (as defined by `str.isalnum`) and converting the remaining characters to lowercase using `str.casefold`.
- **Palindrome**: A Text whose Normalized_Text is identical to its Normalized_Text read in reverse order.
- **CLI**: The command-line interface of the Palindrome_Checker, invoked with `python palindrome.py`.

## Requirements

### Requirement 1

**User Story:** As a developer, I want to check whether a string is a palindrome, so that I can use the result in my programs.

#### Acceptance Criteria

1. WHEN a Text is provided, THE Palindrome_Checker SHALL return `True` if the Text is a Palindrome
2. WHEN a Text is provided, THE Palindrome_Checker SHALL return `False` if the Text is not a Palindrome
3. WHEN a Text with an empty Normalized_Text is provided, THE Palindrome_Checker SHALL return `True`
4. WHEN a Text with a Normalized_Text of one character is provided, THE Palindrome_Checker SHALL return `True`

### Requirement 2

**User Story:** As a developer, I want the check to ignore case, spaces, and punctuation, so that phrases such as "A man, a plan, a canal: Panama" are recognized as palindromes.

#### Acceptance Criteria

1. THE Palindrome_Checker SHALL compute the result from the Normalized_Text of the Text
2. WHEN two Texts differ only in letter case, THE Palindrome_Checker SHALL return the same result for both Texts
3. WHEN two Texts differ only in whitespace and punctuation characters, THE Palindrome_Checker SHALL return the same result for both Texts

### Requirement 3

**User Story:** As a developer, I want invalid input to be rejected clearly, so that bugs in calling code are found early.

#### Acceptance Criteria

1. IF the input provided to the Palindrome_Checker is not a `str`, THEN THE Palindrome_Checker SHALL raise a `TypeError` with a message naming the received type

### Requirement 4

**User Story:** As a user, I want to run the checker from the command line, so that I can test a phrase without writing code.

#### Acceptance Criteria

1. WHEN the CLI is invoked with one or more arguments, THE CLI SHALL join the arguments with single spaces, check the joined Text, and print "Palindrome" or "Not a palindrome" to standard output
2. WHEN the CLI is invoked with one or more arguments and the Text is a Palindrome, THE CLI SHALL exit with status code 0
3. WHEN the CLI is invoked with one or more arguments and the Text is not a Palindrome, THE CLI SHALL exit with status code 1
4. IF the CLI is invoked with no arguments, THEN THE CLI SHALL print a usage message to standard error and exit with status code 2
