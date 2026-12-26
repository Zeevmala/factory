# Ticket #91

Hold out a test set for the water and land classifier. The question the test score has to answer is how the classifier does on stretches of coast it has not seen, so whole blocks of chips are held out together. A block is 10 by 10 chips of one scene.

## Acceptance criteria
- `split_by_block(chip_ids, seed)` returns the training and the test chip ids; the same seed always gives the same split.
- Every chip is on exactly one side, and no block has chips on both sides.
- About `test_fraction` of the blocks are held out, and each side always gets at least one block.
- Fewer than two blocks, or a fraction outside 0 to 1, raises `ValueError`.
- The result records the seed and the held-out blocks.
