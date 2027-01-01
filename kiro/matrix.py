"""Basic matrix operations using plain Python lists."""


def add(a, b):
    if len(a) != len(b) or len(a[0]) != len(b[0]):
        raise ValueError("Matrices must have the same dimensions")
    return [[x + y for x, y in zip(ra, rb)] for ra, rb in zip(a, b)]


def multiply(a, b):
    if len(a[0]) != len(b):
        raise ValueError("Columns of A must equal rows of B")
    return [[sum(x * y for x, y in zip(row, col)) for col in zip(*b)] for row in a]


def transpose(m):
    return [list(row) for row in zip(*m)]


def determinant(m):
    n = len(m)
    if any(len(row) != n for row in m):
        raise ValueError("Matrix must be square")
    if n == 1:
        return m[0][0]
    if n == 2:
        return m[0][0] * m[1][1] - m[0][1] * m[1][0]
    return sum(
        (-1) ** j * m[0][j] * determinant([r[:j] + r[j + 1:] for r in m[1:]])
        for j in range(n)
    )


def print_matrix(m):
    for row in m:
        print(" ".join(f"{v:5}" for v in row))


if __name__ == "__main__":
    A = [[2, 2], [3, 4]]
    B = [[5, 6], [7, 8]]

    print("A + B:")
    print_matrix(add(A, B))
    print("A x B:")
    print_matrix(multiply(A, B))
    print("Transpose of A:")
    print_matrix(transpose(A))
    print("Determinant of A:", determinant(A))
