"""Palindrome checker."""

import sys


def _normalize(text: str) -> str:
    """Keep alphanumeric characters and casefold them."""
    return "".join(ch for ch in text if ch.isalnum()).casefold()


def is_palindrome(text: str) -> bool:
    """Return True if text reads the same forwards and backwards.

    Ignores case, whitespace, and punctuation. Raises TypeError for non-str input.
    """
    if not isinstance(text, str):
        raise TypeError(f"is_palindrome expected str, got {type(text).__name__}")
    normalized = _normalize(text)
    return normalized == normalized[::-1]


def main(argv: list[str]) -> int:
    """CLI entry point. Returns 0 (palindrome), 1 (not), or 2 (usage error)."""
    if not argv:
        print("Usage: python palindrome.py <text...>", file=sys.stderr)
        return 2
    if is_palindrome(" ".join(argv)):
        print("Palindrome")
        return 0
    print("Not a palindrome")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
