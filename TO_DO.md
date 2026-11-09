# M2 — Nutrition Ranges

**Goal:** turn an accepted meal photo into an honest, editable nutrition estimate. Initial output is a range for energy, protein, carbohydrate, and fat — never a falsely precise point estimate.

**Current state:** M1 identifies visible foods and persists `label`, `possible_types`, `possible_preparations`, and per-food confidence. There is no nutrition calculation, USDA lookup, portion estimate, or nutrition UI wired to live data yet.

## 1. UI migration — start here

- [ ] Inventory the existing Scan, Log, and meal-detail UI states that currently use placeholder nutrition values.
- [ ] Define a shared typed nutrition response contract for the frontend before designing components.
- [ ] Replace placeholder calorie/macro fields in `frontend/src/lib/mealLog.ts` with a structured optional nutrition model.
- [ ] Build a reusable `NutritionSummary` component for kcal, protein, carbs, and fat ranges.
- [ ] Add clear states for: processing, unavailable/not eligible, estimate available, and analysis error.
- [ ] Gate every nutrition display on `nutrition_ready` **and** a completed nutrition artifact; do not infer availability from meal `status`.
- [ ] Show range and confidence/uncertainty language; do not render a single precise calorie number.
- [ ] Show the identified foods that informed the estimate, including any meaningful ambiguity.
- [ ] Add an uncertainty note when portion confidence is low (for example: depth, overlap, sauce, or cropped plate).
- [ ] Keep health copy neutral: no health grades, moral language, or medical/allergen-safety claims.
- [ ] Update Scan meal details and Log cards to consume the same contract.
- [ ] Add frontend tests for each state and a responsive/accessibility pass.

## 2. Lock the M2 data and API contract

- [ ] Define the nutrition artifact payload: per-food match, estimated portion range, nutrient ranges, source, and uncertainty reasons.
- [ ] Decide whether the API exposes one meal-level rollup, item-level breakdowns, or both. Recommended: both, with the meal total as the default UI.
- [ ] Define units and rounding rules (`kcal`; grams for protein, carbohydrate, and fat).
- [ ] Define confidence/range semantics so every consumer interprets them consistently.
- [ ] Extend `GET /api/meals/{meal_id}` and its typed backend/frontend models to return nutrition only when available.
- [ ] Add database migration(s) only for fields that require relational queries; preserve the raw nutrition response in the existing `analysis_artifacts` `nutrition` stage.
- [ ] Update the read views, repository models, and route/ownership tests.

## 3. Portion estimation v1

- [ ] Specify a coarse portion-estimation algorithm using visual-food hints and quality context.
- [ ] Convert each food estimate to a gram range, with explicit min/max assumptions.
- [ ] Use `portion_difficulty`, `depth_unclear`, `food_overlap_level`, `plate_visible`, crop, and sauce/occlusion signals to widen ranges.
- [ ] Treat mixed dishes, beverages, and unobservable oil/sauce as high-uncertainty cases.
- [ ] Ensure unresolved `possible_types` and `possible_preparations` widen the estimate rather than selecting one unsupported interpretation.
- [ ] Define a maximum useful range width; return unavailable or request correction when the result would be misleading.
- [ ] Defer segmentation/masks and correction UI unless validation shows geometry is the accuracy bottleneck.

## 4. Nutrition source and matching

- [ ] Implement a USDA FoodData Central client using `USDA_API_KEY`.
- [ ] Create deterministic label/type/preparation-to-USDA search and ranking rules.
- [ ] Build a persistent positive and negative USDA match cache.
- [ ] Store match provenance: queried label, selected USDA food ID/description, match confidence, and source (`usda_match` or fallback).
- [ ] Add request timeouts, retry/backoff policy, 429 handling, and safe degraded behavior.
- [ ] Hand-review a representative match set, especially the app’s target foods and cuisines (e.g. jollof rice, egusi, plantain preparations).
- [ ] Decide the fallback policy for absent/poor USDA matches. Any model-based fallback must be materially wider and visibly identified as an estimate.

## 5. Calculation pipeline

- [ ] Add a nutrition stage after visible-food analysis (and quality-context consumption) in the meal analysis flow.
- [ ] For each plausible food match and portion bound, calculate kcal/protein/carbohydrate/fat bounds.
- [ ] Aggregate item ranges into a meal range without hiding ambiguity.
- [ ] Persist successful, unavailable, and error outcomes as `analysis_artifacts` rows for stage `nutrition`.
- [ ] Record model/prompt/config provenance where a model participates.
- [ ] Make reruns possible from stored artifacts without repeating upstream model calls.
- [ ] Ensure nutrition-stage failure never loses the meal or its M1 food results.

## 6. Validation and safety gates

- [ ] Freeze and pass the M1 food-identification evaluation gate before trusting nutrition output.
- [ ] Establish a hand-labeled M2 evaluation set with known portions/nutrition across cuisines and difficult photos.
- [ ] Measure range coverage and width by food type, cuisine, source (USDA/fallback), and portion-confidence tier.
- [ ] Set acceptance targets for match quality, range coverage, median width, latency, and failure rate.
- [ ] Verify production USDA limits and cache hit rate; live per-food lookup must not be the steady-state path.
- [ ] Load-test the upload path with M2 enabled and decide whether synchronous analysis remains viable.
- [ ] Add observability for match failures, cache performance, provider errors, estimate width, and end-to-end latency.
- [ ] Add backend, database, API, and frontend integration tests for successful, ambiguous, unavailable, and degraded cases.

## 7. Scope explicitly deferred from M2

- [ ] Do not imply support for medical conditions, allergy safety, or diagnosis.
- [ ] Do not add micronutrients, sodium, fiber, saturated fat, added sugar, cholesterol, or glycemic metrics until their data quality, portion assumptions, and product presentation are separately specified.
- [ ] Do not add segmentation/masks, exact serving-size correction, recipes/brands, or restaurant nutrition unless validation justifies them.

## First implementation slice

- [ ] Complete the UI migration and typed frontend contract using mocked fixtures that represent the agreed API payload.
- [ ] Review the screens and lock the presentation/uncertainty behavior.
- [ ] Then implement the backend nutrition contract and wire the UI to live data.
