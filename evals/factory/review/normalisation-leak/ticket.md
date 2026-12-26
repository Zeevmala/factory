# Ticket #88

Standardise the embedding features before they reach the classifier, and split them by spatial block.

## Acceptance criteria
- `prepare(features, blocks, test_blocks)` puts every row whose block id is in `test_blocks` in the test set and the rest in the training set.
- Each feature is standardised to zero mean and unit variance.
- The mean and the standard deviation are returned, so inference applies the same ones.
