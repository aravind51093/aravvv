a = float(input("Enter first number: "))
b = float(input("Enter second number: "))

print(f"Addition:       {a} + {b} = {a + b}")
print(f"Subtraction:    {a} - {b} = {a - b}")
print(f"Multiplication: {a} * {b} = {a * b}")

if b == 0:
    print("Division:       cannot divide by zero")
else:
    print(f"Division:       {a} / {b} = {a / b}")
