def bubble_sort(arr):
    """Sort a list in ascending order using bubble sort."""
    n = len(arr)
    for i in range(n - 1):
        swapped = False
        for j in range(n - 1 - i):
            if arr[j] > arr[j + 1]:
                arr[j], arr[j + 1] = arr[j + 1], arr[j]
                swapped = True
        if not swapped:  # list already sorted, stop early
            break
    return arr


if __name__ == "__main__":
    data = [64, 34, 25, 12, 22, 11, 90,64,87,8,87,123,876]
    print(bubble_sort(data))  # [11, 12, 22, 25, 34, 64, 90]
