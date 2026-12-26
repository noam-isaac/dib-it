# Coding preferences

- Strongly prefer pure functions and immutable data transformations. Return new values instead of mutating inputs, shared state, or local accumulators.
- Prefer declarative collection methods such as `map`, `filter`, and `flatMap` over `for` loops where practical; a `reduce` callback should also avoid mutating its accumulator.
- Keep side effects at explicit boundaries so the core logic is easy to reason about.

## Commands

- Use Bun, never pnpm or npm: `bun.lock` is the only lockfile. Install with `bun install --frozen-lockfile`.
- `bun run check` is the full validation: unit tests, lint, build and Chromium browser suites.
- `bun test` runs the unit tests; `bun test tests/plan-fit.test.ts` runs one file.
- `node tests/browser/<name>.mjs` runs one browser suite. Install Chromium once with `bunx playwright install chromium`. Add new suites to `test:browser` in `package.json`, or `check` and CI skip them.
- `bun run test:firebase` runs the Firestore emulator tests. It is not part of `check` and needs Java 21+.
- `bun run deploy` publishes to production. Never run it unless asked.

## Gotchas

- Save schedule changes only through `saveEdit`, `replaceWorkspace` (`src/models.ts`) or `inWorkspaceLock` (`src/workspaceLock.ts`). Writing to storage directly can lose edits made in another tab.
- Local dev with the maintainer's `.env.local` uses the production Firebase project, so signed-in edits there change real data. The preview site uses the same project but saves to `previewUsers` instead of `users` (`googleCollection` in `src/googleConfig.ts`). Keep them separate.
- A browser test that starts a Vite server needs its own `cacheDir`; sharing the dev server's cache can crash a running preview.
- Read [MAINTAINING.md](MAINTAINING.md) before changing data feeds or interface colors. The feeds are generated and published by the separate Tools repository; `vendor/tau-tools` is only a pinned submodule of it, so editing it here does not change the app's data.
