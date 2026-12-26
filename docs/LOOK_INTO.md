🔲 Tighten UFW
🔲 Move docker-compose.yml / nginx.conf into the repo so config deploys with code
🔲 Add automated Docker image cleanup
🔲 Add monitoring/alerts
🔲 Build a nicer one-command rollback process
🔲 Before public M1 rollout: measure second-model-call cost, set a spend alert/cap, and add per-user/IP upload rate limiting

## Post-MVP: improve estimates for mixed foods and drinks

Soups, stews, smoothies, shakes, bowls, and restaurant dishes cannot be
accurately measured from one image alone: their hidden ingredients, recipe,
fat/sugar additions, and serving volume are not visually knowable. After MVP,
test a lightweight correction flow that lets a user optionally provide:

- a recipe, restaurant dish, or packaged-product/brand name;
- ingredients and rough amounts, or a serving/container size;
- an additional photo when it materially improves portion context; and
- corrections to the foods Platter identified.

Keep the default M2 experience lightweight. These inputs should refine a
range, never imply a photo-only estimate is exact.

## M1 synchronous analysis: private-MVP operating note

**Decision:** M1 will keep analysis synchronous during private MVP development.
An accepted upload runs the existing quality gate and then exactly one
visible-foods model call in the request. Rejected photos must skip the second
call. This preserves the current simple upload/response loop while the food-ID
prompt and schema are being iterated.

**Known constraints:** the backend is one container with a default limit of
2 CPUs (`deploy/docker-compose.prod.yml`), and the async upload route directly performs blocking OpenCV, R2,
and model work. A second vision call can therefore increase both upload latency
and interference with concurrent requests. The deployed request deadline is
not yet verified: nginx allows an API request 90 seconds (`deploy/nginx.conf`),
but Cloudflare's own limit in front of it has not been checked.

**Before public rollout, record evidence for:**

- DNS/certificate, Cloudflare Tunnel health, and authenticated
  `GET /health` through the public path.
- The actual Cloudflare timeout plus every upstream and client timeout.
- Current and M1-enabled authenticated upload p50/p95, timeout/error rates,
  and per-stage model latency.
- A small one-, two-, and five-concurrent-upload test: upload latency,
  timeout/errors, health latency, container CPU/memory, and model failures.
- A M1 operating envelope: allowed concurrency, maximum p95, remediation
  trigger, representative second-call token/cost samples, a budget owner, and
  an alert/cap or monitored rate limit.

**Switch to durable async analysis** (queue + worker, durable processing
state, retries/idempotency, and client polling or push) before public rollout,
or sooner if the real request deadline is approached, public-path timeouts
occur, concurrency harms health/latency, or a future stage adds enough model
work that the synchronous envelope is exceeded. FastAPI `BackgroundTasks` is
not a production alternative: it reduces client wait time but neither adds
capacity nor survives a container restart.

## Compare AI models fairly before choosing one

Both AI calls use Haiku 5.5 for now because it is cheapest. Choose the
long-term model with a proper comparison before public launch, and again when a
new model comes out.

**Why:** on 2026-12-26 the M1 prompt used jollof rice as its example. Haiku got
a hard jollof photo right 6 out of 6 times. With a prompt that names no dish,
it got the same photo right 1 out of 7 times, while Opus 4.8 (1 run) and Sonnet
5.6 (2 runs) got it right. The prompt was giving away the answer.

**Keep it even:**

- Use the same labelled photos, image size, quality context, output format and
  scoring for every model. Label the photos before seeing any model's answers.
- Never name a food from the test photos in the prompt.
- Start every model on the same prompt. If one gets its own tuning, give the
  others the same effort, and tune on different photos from the final test.
- Run each photo at least 3 times, because answers change between runs. Count
  duplicate photos once.
- Compare effort levels too, not only models.
- Test the quality check and food identification separately. They can use
  different models.

**Measure:** foods found, foods wrongly added, correct names by cuisine, count
accuracy, whether high confidence really means correct, bad photos rejected,
agreement between runs, cost per scan and response time.

**Choose:** the cheapest model that passes the M1 thresholds in
[`M1.md`](M1.md), overall and for each cuisine. Give more weight to mistakes
that change the calories than to ones that only change the name.

Rough cost per scan so far: Haiku for both calls 0.13 cents, Sonnet for food
identification 1.3 cents, Opus 4.8 for both 4.8 cents.

## M2: USDA limits and alternate nutrition data sources

Investigate this before enabling broad live M2 traffic. Keep implementation
requirements in [`M2.md`](M2.md); this section tracks open provider questions.

- Confirm the effective FoodData Central quota and rate-limit behavior from
  response headers in the deployed environment. The quota is shared by traffic
  behind the same egress IP, so multiple app instances may consume one budget.
- Estimate request volume per scan and at expected concurrency. Decide whether
  cached search/detail data and batched detail calls keep expected use inside
  that shared budget. Define the 429 cooldown and operator alert threshold.
- Compare alternate nutrition APIs or downloadable datasets for foods where
  USDA search coverage or preparation matches are weak, including regional and
  mixed dishes. Check source quality, cooked/raw basis, nutrient completeness,
  portion units, licensing, cost, availability, and service limits.
- Decide whether a reviewed secondary source can serve a high-confidence
  match when USDA has no suitable candidate. Do not treat another provider as
  a way to accept a semantically weak match; preserve source and match
  provenance and abstain when all candidates are poor.
- Consider a local snapshot/cache for reviewed common foods as protection
  against provider outages and rate limits. Define how data versions and
  corrections are refreshed.

## Upload limit before public use

Not built yet. Add it before anyone else can use the app: every scan costs money,
and nothing stops one account or a script from uploading all day.

- Limit scans per user per day. Start with 20, about 4 cents a day at most.
- The owner's account has no limit. Mark it in the database or server settings,
  never in frontend code.
- Also limit new accounts per IP address, or people can sign up again for more scans.
- Check the limit before saving the photo or calling Claude, and say when it resets.
- Set a spending limit and alert in the Claude Console as a backstop.
- Until this exists, keep `VITE_PUBLIC_ACCESS_GATE=true` in
  `.github/workflows/prod.yaml`. That only hides the pages, so sign-up and upload
  on the API need closing too.

## Portion accuracy

Portion weight is the biggest source of calorie error. Results so far are in
[`M2.md`](M2.md) under "Portion test".

- **Weigh our own meals.** Weigh 20 to 30 meals, including West African dishes and
  photos taken at an angle, and scan each one a few times. The research plates used
  so far are US cafeteria food photographed from above.
- **Let users correct the portion.** A quick smaller/larger or piece-count control
  on Scan. The user knows things a photo cannot show.
- **LiDAR portions in the mobile app (planned).** Platter is mobile first and web
  second, so measure food volume with the phone's depth sensor and turn it into
  grams. In the Nutrition5k study, adding measured volume cut weight error from
  18.8% to 13.7%.
  - Only iPhone Pro models have LiDAR. Other phones and the web still need the
    photo-only estimate, so that has to stay good.
  - It needs a native camera screen: a normal photo upload has no LiDAR depth map.
  - Volume still needs a density per food to become grams, and depth cannot see
    under the top layer of food.
- **Opus as a paid extra.** It costs about 2 to 4 cents a scan against 0.2 cents for
  Haiku. It is steadier between scans.
- **Refit the weight correction on more foods.** Haiku's grams are multiplied by
  0.76, fitted on 19 research plates. Refit on more plates and our own weighed
  meals, and test whether separate numbers per food type or portion size do better.
  Always score on plates that were not used for fitting.
- **Ask for an object of known size** in the photo when the plate is not visible.
- **Try cups and pieces again** only with a stronger model or stricter checks.
