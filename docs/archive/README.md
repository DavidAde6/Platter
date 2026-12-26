# Archived planning documents

These files record completed M1 planning and the pre-M1 build plan. They are
kept for historical decisions only; they are not active implementation
instructions.

See [`../README.md`](../README.md) for the current documentation map.
`AnalysisPipeline.md` contains superseded design proposals and is not the
active M2 technical plan; use `../M2.md` for M2 decisions.

## Old mock screens

The mock Discover, preferences, recommendation, swap and taste replay pages
were deleted in commit `aa40d7b`. Their styles are still in
`frontend/src/app-layout.css` for when those screens are built. To see the
pages:

```sh
git show aa40d7b^:frontend/src/preview/PreviewPages.tsx
```

Class names in that file start with `preview-`. They now start with `app-`, so
`preview-button` is `app-button`.
