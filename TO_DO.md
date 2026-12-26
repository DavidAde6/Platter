# Active work

M2's implementation plan and decisions live in [`docs/M2.md`](docs/M2.md).
This file is only a short progress pointer so there is one authoritative
checklist.

## M2 status

- [x] Verify the configured USDA key, live search endpoint, and food-detail
  endpoint with a small smoke check (five searches and one detail call
  returned HTTP 200 on 2026-12-25).
- [ ] Define supported foods, USDA match/abstention thresholds, and portion
  error targets.
- [x] Implement the backend USDA client (2026-12-26).
- [x] Cache USDA searches and pause after a 429 (2026-12-26).
- [ ] Evaluate alternate data sources in `docs/LOOK_INTO.md`.
- [ ] Update M1 to preserve separate food instances and return regions for M2;
  replace the 12-entry rejection with measured limits and explicit partial
  result behavior.
- [ ] Build and review the USDA candidate-matching set, including preparation
  and cuisine edge cases.
- [x] Match niche foods USDA does not list to a close substitute or "none"
  (2026-12-26).
- [ ] Give M1 more detail on niche foods, and measure how often the cut of meat
  it names is right (added 2026-12-25, only checked on two photos).
- [ ] Let the user confirm a food the photo cannot settle, such as meat hidden
  under salad: chicken, beef, goat, fish or not sure. A second AI look did not
  resolve it.
- [ ] Improve how Haiku tells similar dishes apart (it often calls one jollof
  photo "mexican red rice"). Options: use the cuisines a user usually eats as a
  hint, or move only food identification to Sonnet (about 1.3 cents a scan).
- [ ] Test the quality check on more photos that should be rejected; it moved to
  Haiku on 2026-12-25 with only one saved rejection to compare against.
- [ ] Determine the portion evidence/model needed for separate food instances
  and measured gram ranges.
- [x] Save and show per-food results and a meal total (2026-12-26).
- [x] Test portions on 50 weighed research plates, and correct Haiku's grams with
  a multiplier (2026-12-26). Results are in `docs/M2.md`.
- [ ] Refit the multiplier on more weighed foods, including our own meals.
- [ ] Pass held-out per-food matching and portion evaluation gates.

## Public launch

- [ ] Decide on a catch phrase.

See [`docs/README.md`](docs/README.md) for which project documents are current
and which are historical references.
