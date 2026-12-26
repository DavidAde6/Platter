# Documentation map

Use this page to find the current source of truth. Older planning files remain
for context; they are not active implementation checklists.

## Start here

- [`Guide.md`](Guide.md) — what the application currently does, its API,
  database, and local development workflow.
- [`M2.md`](M2.md) — the active M2 plan for per-food USDA matching and portion
  estimates. This is the decision record for M2 scope and order.
- [`UI_PLAN.md`](UI_PLAN.md) — plan for the scan results, Logs and menu.
- [`M1.md`](M1.md) — M1 build brief and its evaluation/release gates. Refer to
  `Guide.md` for what is implemented now.

## Product and system references

- [`Vision.md`](Vision.md) — product vision and experience principles.
- [`MVP.md`](MVP.md) — broader MVP scope and product risks; older milestone
  sequencing is context, while `M2.md` controls current M2 work.
- [`Architecture.md`](Architecture.md) — system boundaries and services.
- [`database.md`](database.md) — database reference.
- [`InfrastructureRunbook.md`](InfrastructureRunbook.md) — deployment and
  operations reference.
- [`LOOK_INTO.md`](LOOK_INTO.md) — deferred investigations and future gates.

## Historical and supporting material

- [`AnalysisPipeline.md`](AnalysisPipeline.md) — earlier pipeline design.
  Some proposals in it (segmentation, fusion, and graph shape) predate the
  implemented M1 pipeline; use `Guide.md` for current behavior and `M2.md` for
  active M2 decisions.
- [`archive/`](archive/) — superseded planning snapshots retained for history.
- [`archive/PLANS.txt`](archive/PLANS.txt) — legacy phase plan; not the active task
  list.

The root [`TO_DO.md`](../TO_DO.md) is a short pointer to the active M2 plan,
not a second copy of its implementation checklist.
