# Ticket #63

The legend breaks are computed from the data's quantiles.

## Acceptance criteria
- `breaks(values, 5)` returns 4 ascending break values at the 20th, 40th, 60th and 80th percentiles.
