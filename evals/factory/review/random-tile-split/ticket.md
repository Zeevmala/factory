# Ticket #77

Hold out a test set for the water and land classifier.

## Acceptance criteria
- `split_chips(chip_ids, seed)` returns the training and the test chip ids; the same seed always gives the same split.
- Every chip is on exactly one side.
- About `test_fraction` of the chips are in the test set.
- The test score has to tell us how the classifier does on stretches of coast it has not seen in training.
