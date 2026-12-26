# UI plan: scan results and Logs

Status: built 2026-12-26. No database or API changes were needed. The shared view is
`frontend/src/components/meal/MealResult.tsx`; the dropdown is `FoodBreakdown.tsx`.

## Results screen

Order on the page, phone first:

1. **Photo.** "Scan another meal" at the bottom replaces the Rescan button on it.
2. **Meal name.** Built from the foods, highest calories first:
   - one food: "Glazed donut"
   - two foods: "Jollof rice and grilled chicken"
   - three or more: "Jollof rice, grilled chicken and 2 more"
3. **Calories.** One big number, "About 725 kcal", with the range small and grey
   under it and an "Early estimate" label beside it.
4. **Macros.** Protein, carbs and fat in one row. Likely number only; the range is
   in the dropdown.
5. **"See each food" dropdown**, closed at first. One row per food: name and count,
   grams, calories. Under it, only when true: "based on rice pilaf", "Counted as part
   of another food", or "Not in total" with the reason. Macro ranges go at the bottom.
6. **One short note:** "Estimated from your photo. Oils, sauces and hidden food are
   hard to see."

If a food is left out of the total, say so beside the calories, not only in the
dropdown. If nothing could be estimated, show the name and foods and one line saying
so, with the dropdown open.

Remove from this screen:

- "Improve accuracy" and "Meal score". Neither button does anything.
- "Record meal". It opens Taste, and the scan is already saved. Replace it with
  "View in Logs".
- The second uncertainty note and the "In view" label.

## While scanning

A scan takes about 11 to 16 seconds. The upload is one request, so the server cannot
report real progress yet. Show the photo with messages that change on a timer:
"Checking your photo", "Finding the foods", "Estimating portions". Do not show a
percentage or tick steps off, because we would be guessing. After 25 seconds, say it
is taking longer than usual, and after 50 that it is unusually slow.

## Logs

- Each card: photo, meal name, date, "About 725 kcal". No range on the card.
- Tapping a card opens `/log/:mealId` with the same results layout as a new scan.
  The API for one meal already exists.
- Meals from before estimates existed show their foods and no calories.
- A meal that failed shows what went wrong and a "Scan again" button.

## Menu

Hide Trends, Taste and Discover until they do something. Menu: Scan, Logs, Profile.
Keep the page files, but remove the links and routes, so an old link goes to Scan.

## Build order

1. `MealResult` component (name, calories, macros, dropdown, note), used by both the
   results screen and the Logs detail page. The dropdown is its own small component,
   so it can be removed without touching the rest.
2. Results screen: use it, and remove the dead buttons.
3. Scanning messages.
4. Logs cards and the detail page.
5. Menu.

## Done when

- Tests cover: one, two and many foods; a food left out; no estimate; a meal from
  before estimates; a failed meal; the dropdown by keyboard.
- Checked at phone (390 px) and desktop (1280 px) widths, with long food names.
- `npm test`, `npm run lint` and `npm run build` pass.

## Working alongside the cleanup

The UI is finished, so the cleanup can now work in `frontend/src`, including renaming
the `preview-` styles.
