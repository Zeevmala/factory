# Ticket #85

Legend breaks are wrong when values have different numbers of digits.

## Acceptance criteria
- `breaks([1, 2, 10, 20, 100], 5)` returns `[2, 10, 20, 100]`.
