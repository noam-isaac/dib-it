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

## Working in this fork

- This project targets `noam-isaac/dib-it`. Before a GitHub write, verify the owner and repository from the remotes or repository metadata. With shell access, check fetch and push URLs using `bun scripts/check-fork.mjs <remote>`. Confirm the write tool itself targets that owner and repository. For a new PR, choose the repository explicitly when the tool offers a selector. A project-bound tool without a selector is usable only if a read with the same binding confirms the intended repository. If the target is unknown or wrong, hold the write. Verify the returned URL. For actions bound to an existing PR, verify that PR’s repository and head. A different CLI default matters only for operations that rely on it.
- For UI comparisons use the original view and the changed view with the same populated data, theme and full viewport size. Capture each side at full size before placing the images side by side. Keep existing fields, colors and behavior outside the request. Discuss removals first.
- For a parallel subset of browser tests run `node scripts/browser-suites.mjs plan-insights annual-exams` with the desired suite names. Check every requested result. The subset command runs each name once with the current environment.
- When using the release workflow, check the conversation before merging or publishing. Unless the user explicitly waived preview review, there must be a preview handoff for the current change followed by the user's approval. If either is missing, show the PR, verified stable preview and visual evidence, then wait. A general request to merge and deploy cannot approve an unseen preview. After approval, finish the release without asking again.
