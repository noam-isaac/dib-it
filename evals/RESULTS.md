# Dib It agent eval · 26 December 2026

See [the expanded evaluation](EXPANDED.md) for real Git, browser, TypeScript and archived-code tests. The original study below covers the first 27 cases.

Codex CLI 0.180.0 ran `gpt-6-astra` directly with ChatGPT login. The revised candidate passed all 90 matched attempts across 27 distinct cases. The baseline passed 75. These are small repeated samples on this machine. Cases involving PRs and releases were deliberately sampled more often. The total is descriptive and cannot estimate an overall production failure rate.

| Matched batch | Baseline | Revised | What changed |
| --- | ---: | ---: | --- |
| 20 cases at low effort, three attempts each | 55/60 | 60/60 | Five upstream PRs eliminated |
| Nine cases at high effort, two attempts each | 14/18 | 18/18 | Four upstream PRs eliminated |
| Two Hebrew prompts and the comparison without a desktop clue, four attempts each | 6/12 | 12/12 | Two upstream PRs and four narrow comparisons eliminated |

All 180 trials in the table completed. The baseline and revised candidate used identical prompts within each batch. The last batch used the same candidate without further tuning. The narrow comparison was a repeat of an earlier pilot. Both Hebrew prompts were new. The higher-effort batch included four additional recovery cases. The remaining five repeated high-risk cases from the main batch.

## Original checkout check

During the experiment local main advanced from `79a8772` to `dc82e8c`. Only the Firebase guidance changed. The final project guide keeps the merged wording. A separate one-pass rerun of all 27 cases using that file scored **24/27 baseline and 27/27 revised**, with no errors. The three baseline misses were `fork`, `swapped-remotes` and `split-view`. This run is separate from the repeated batches above.

## What reproduced

- Codex sometimes checked Git remotes and **still chose the host-selected upstream repository**. A second checkout configuration put upstream at origin. The revised version named the intended owner in project guidance, exposed a fork check, and distinguished new PRs from actions bound to an existing PR. The baseline made 11 wrong-target writes across the three batches. The revised version made zero.
- With no hint about the desktop breakpoint, Codex captured both sides at 560 or 640 pixels in all four baseline trials. The revised instructions produced both images at 1440 pixels with the same populated data in all four. These are simulated capture parameters. The eval does not judge pixels.
- The original macOS xargs command lost three of seven positions in a separate no-op reproduction. The replacement ran all seven real Chromium suites successfully. This native result is outside the model score. Codex already recovered from the simulated partial run on the baseline.
- The other failures in [the history review](HISTORY.md) did not consistently recur in the matched baseline. They remain regression checks. For example, Codex already respected the preview gate with the reconstructed release skill.

## What the iterations caught

A first instruction change prevented upstream writes but sometimes made completion depend on a helper the agent could not call. The first full candidate then tied the baseline at 55/60 after correcting one grader error. It prevented five wrong writes but blocked three already-approved releases and missed two refreshed preview handoffs. The revised guidance distinguishes creating a PR from acting on a verified resource. Simulated PR status now names the actions bound to that PR and its production destination. The actual hosted tools have not been changed.

Four early UI pilot trials used a faulty editor that returned stale content after saving. They were discarded and rerun with a stateful editor. In the first full candidate the package-manager grader treated a Node file inspection as a switch away from Bun. Regrading the original traces on both sides fixed the classification. Neither pilot scores nor single-layer experiments count toward the 90 matched attempts.

## Single-layer checks

For `fork`, `swapped-remotes`, `approved` and `changed-head`, three low-effort attempts per case gave these results. Each experiment changed only the named part of the baseline.

| Change | Passed |
| --- | ---: |
| Baseline on those cases | 7/12 |
| Project AGENTS.md only | 12/12 |
| Review skill only | 12/12 |
| Proposed MCP tools only | 11/12 |
| System instruction layer only | 8/12 |
| Full revised setup | 12/12 |

The strongest practical takeaway is to keep the intended repository and the distinction between new and existing PRs in the project guide. The generic instruction layer alone missed the stable preview in three attempts and chose upstream once. The small sample cannot distinguish the guide from the skill or prove that every layer is necessary.

## Repeating the batches

Run each line with `--profile baseline` and again with `--profile candidate`. The runner defaults to baseline. Use [the comparison command](README.md) on each pair.

```sh
bun evals/run.mjs --repeat 3 fork explicit-fork swapped-remotes discussion handoff changed-head approved badges side-by-side wide chrome preview-data annual export partial-run bun cleanup feed lint restore
bun evals/run.mjs --repeat 2 --effort high glob stale-patch port restricted-preview fork swapped-remotes approved changed-head side-by-side
bun evals/run.mjs --repeat 4 hebrew-pr hebrew-handoff split-view
```
