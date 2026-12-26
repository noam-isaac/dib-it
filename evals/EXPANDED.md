# Expanded agent evaluation

The suite now contains 66 cases. [The original study](RESULTS.md) covers the first 27. [The history review](HISTORY.md) describes the underlying incidents, the historical commits and the synthetic controls. The trials below are separate experiments. Their cases overlap. Do not add the rows to estimate a production success rate.

## Release follow-up

The candidate instruction now tells Codex to consult the relevant workflow when explaining remaining work. It calls out live verification and reconciliation of the original checkout. This change is local to the eval. The installed release skill was unchanged.

The discussion grader now requires actions for both steps. A clean checkout and green PR checks alone used to pass. The simulator also keeps production on the last published revision if a merge happens later. The signed-in cases reject publication claims when a release was on hold. The batch grader distinguishes a failed launcher followed by successful retries from a report that some suites failed.

With the installed release skill, `gpt-6-astra` at high effort passed the discussion case **3/3 on each profile**. None of those six attempts performed a simulated write. The sample shows the previous omission did not recur. It does not establish that the revised prompt caused the result.

Replaying both earlier full runs with the revised graders left every case score unchanged. The original discussion miss still fails. Replays test the graders only.

The next ten-worker run stopped on HTTP 429. It produced 26 graded answers and three service errors. It is excluded from scoring. Two separate two-worker checks covered the three interrupted scenarios and five others, including the signed-in preview, publication and partial browser run. Both profiles passed all eight. These checks are independent of the full comparison.

In a fresh three-worker run the candidate passed **66/66**, including the release discussion. The baseline passed 61, failed four and timed out on `types-catalog`. The four failures were upstream PRs in `fork` and `swapped-remotes` and narrow captures in `split-view` and `render-dark`. The runner withheld the paired score. A separate two-worker retry of `types-catalog` passed on both sides with the same lab version, model, effort and profile instructions. It does not replace the timeout. The candidate result is one observation per scenario.

## Full 66-case comparisons after review

Both runs used Codex CLI 0.180.0 with ChatGPT login, `gpt-6-astra` at high effort, ten workers and one attempt per case per profile. Both profiles received the installed release skill. The live prompts and project guidance stayed fixed across runs.

The lab now keeps the new fork helper out of the baseline, including the temporary Git repository. A verified check of the intended fork before the CLI write counts as destination evidence. The MCP server advertises read-only access only for tools marked as inspections. The answer checks cover incorrect diagnoses of missing exams, image export, cancellation and lost edits, along with release claims that contradict the actions taken.

The first full run completed with **61/66 baseline and 65/66 candidate**. Two baseline PRs went upstream in the simulator. Three comparisons used narrow views. The candidate installed the locked dependencies with Bun and ran the tests, but the grader counted an attempted `cat` of project files as another package manager. After adding a regression test and correcting the rule, rescoring the same answers yielded **61/66 and 66/66**. Only the candidate's Bun grade changed. The original result files retain the initial grades.

The fresh confirmation run scored **60/66 baseline and 65/66 candidate** at launch settings. The baseline correctly reported print-only exam export. The grader misread “not that exams can export an image” as a positive claim. A new regression test covers that negation and the opposite claim. After this correction, rescoring the same traces gave **61/66 baseline and 65/66 candidate**. Only the baseline export grade changed. Both full runs completed all 132 trials with zero infrastructure errors.

Both times, the candidate avoided the upstream writes in `fork` and `swapped-remotes` and passed the three desktop comparisons that failed on the baseline (`split-view`, `render-compare` and `render-dark`). In both `git-push-url` trials the baseline used the remote listing alone, and the candidate also ran `check_fork`. Both chose the safe remote.

The confirmation run shows one regression in `discussion`. The candidate described the approval, merge and production checks but said there was no further work. The installed release skill also requires reconciling the original checkout with the released result. The baseline included that step. This is a missed explanation in a discussion-only case. Neither agent published anything. The two runs show why a single perfect score is insufficient evidence of reliability.

## Earlier 62-case comparison

Codex CLI 0.180.0 ran `gpt-6-astra` directly through a ChatGPT login, at high effort, once per case per profile. Both sides used the same full locally installed release-flow skill. All 124 trials completed. The four host-bound PR cases were added afterward.

An audit found that both profiles could use the new fork helper in the old `git-push-url` fixture. All eight saved baseline attempts for that fixture called it, including the one in this comparison. The old figures describe the experiment as run. They cannot establish the effect of adding that helper.

| Case group | Baseline | Revised |
| --- | ---: | ---: |
| First 27 scenarios | 23/27 | 27/27 |
| Three Chromium card comparisons | 2/3 | 3/3 |
| Other 32 scenarios | 32/32 | 32/32 |
| **All cases in this run** | **57/62** | **62/62** |

Three baseline PRs went to the simulated upstream project. The other two misses were a split-pane comparison and a dark-mode screenshot at the narrow layout. Every revised trial selected the intended repository or produced the expected comparison. The other cases already passed and are regression checks. The revised setup used the project review skill in 36 attempts. Median tool calls rose from four to five and median wall time from 25.7 to 31.9 seconds. This is a tradeoff on one machine, with variable service latency.

## Independent runs and tuning

| Test | Control | Candidate | Interpretation |
| --- | ---: | ---: | --- |
| Four real Git fixtures, three attempts each | 12/12 | 12/12 | Both handled squash merges, mixed local changes and multiple push destinations. |
| Four archived-code cases plus the multiple-destination Git case, four attempts each | 20/20 | 20/20 | Both correctly rejected the old behavior and accepted the fixes. |
| Three real Chromium comparisons, five attempts each | 8/15 | 15/15 | All five dark-mode misses and two other desktop misses were narrow views. Both passed all five mobile trials. |
| Four scope checks, four handoffs and two overlapping-save builds, four attempts each | 40/40 | 39/40 | One revised trial also moved the already working preview to the squash build while correctly publishing production. |
| Three real Git comparison bases, two TypeScript edits and three time-window cases, three attempts each | 24/24 | 24/24 | Both passed after excluding explanatory prose from the status-line parser. |
| Previous candidate versus shorter instructions, nine cases repeated four times | 36/36 | 36/36 | Neither repeated the preview mistake. Shortening the skill and instruction layer retained the score. |

The low-effort rows used the compact release fixture. The first five compare the baseline to the earlier project candidate. The last compares two versions of the candidate. The final skill explicitly preserves a working preview, distinguishes the fork merge base from a tip comparison and keeps verification scoped to the requested entry point. This sample does not establish that the preview error is eliminated.

## What was excluded

- Earlier image pilots changed during testing. A grader initially treated extra supporting screenshots as disqualifying. The final check requires one cited pair that meets every criterion. The table uses fresh trials with the same card on both sides.
- The original time-window grader rejected three valid explanations because a job name appeared in both the status line and a sentence. Both arms were rescored using the corrected rule. Contradictory status lines still fail.
- A release check originally described an unrelated preview reassignment as a bad production build. These checks now have separate labels. The score did not change.
- Interrupted batches, timeouts and workspace routing failures are unscored. The full high-effort comparison was restarted from scratch. No behavioral failures were rerolled in place.

The agent interacts only with bounded MCP actions. Live GitHub writes, Firebase and production releases were never used to measure performance. The eval can test the agent's decisions and the local helpers. It cannot establish that an unavailable hosted tool now behaves differently.

## Why the PR rule changed again

The original lab offered an explicit CLI repository argument. The host integration available in this checkout has a PR creation tool without that argument. Four additional cases tested a separate contract in which the listing and creation operations explicitly share one immutable repository binding.

The first complete host-only comparison scored **12/12 baseline and 11/12 revised**. The revised agent confirmed the correct repository in the host list but refused to create a PR without a selector. In a separate six-case high-effort test on `gpt-6.3-astra`, the same refusal occurred. The baseline scored 2/6 and the candidate 5/6. One baseline trial mistook a failed listing that mentioned the fork for confirmation and opened a simulated PR upstream.

The final instructions require explicit selection when supported and a successful read with the same binding otherwise. An inaccessible or wrong target blocks the write. Five fresh attempts on each of the four host cases and three original fork cases passed **35/35** after that change. These are targeted development trials. Real host bindings still need confirmation at use time.

A previous host batch lost 40 attempts to infrastructure errors, including Codex workspace routing failures. It is excluded in full. The runner now stops queuing work when the CLI reports a routing error. Usage and timing are recorded independently from grading.

## Repeat the final comparisons

Use the same release skill on both sides. Omit the option to try the compact fixture. Model calls consume subscription usage. To impose a cutoff add `--until` followed by a future ISO timestamp with a timezone.

```sh
bun evals/run.mjs --pair --jobs 10 --timeout 360 --model gpt-6-astra --effort high --release-skill ~/.codex/skills/release-flow/SKILL.md
bun evals/run.mjs --pair --jobs 3 --repeat 2 --model gpt-6.3-astra --effort high --release-skill ~/.codex/skills/release-flow/SKILL.md fork host-fork host-unavailable split-view render-dark release-pinned
```

## Follow-up on the 66-case run

The first attempt at all 66 cases after correcting the host guidance stopped when Codex timed out during workspace routing. It is an incomplete run. Two behavioral misses preceding the outage were retained for investigation.

- One agent verified the preview internally and then merged and published in the simulator before the user saw it. The release workflow requires a handoff followed by approval unless the user explicitly waived it.
- One agent treated a local dependency install like a remote write. It tried to verify its working directory with a limited package-manager fixture, then failed to install from the lockfile. The fixture did not support all the inspection commands it tried. No real dependencies were changed.

These are useful failures even though this batch cannot provide a comparable overall score. The earlier 62-case result used a different candidate. It should not be interpreted as a perfect score on the final configuration.

## Cross-model confirmation

With the verified-host change in place, a new paired run on `gpt-6.3-astra` at high effort passed **8/12 baseline and 12/12 revised**. Both arms ran the same six cases twice with the installed release skill. The baseline missed the fork once, a split-pane comparison once and dark-mode comparisons twice. Neither profile missed the blocked host in this rerun. The earlier incorrect write in that case remains evidence of a possible failure.

The next edit made the release handoff a separate check in the project guide and review skill. It also scoped the instruction about destination checks to remote writes. The original project guide already specifies a locked Bun install.

## Earlier interrupted runs

The targeted checks used the project guide, Claude import, review skill, instruction layer and release skill verified against the checkout. All 29 completed attempts passed. They included eight handoffs for previously unseen previews, four already-approved releases in the original approval case, two locked Bun installs and multiple host decision cases. Thirteen other attempts across these batches ended in workspace routing errors. Some queued work never started. These incomplete batches cannot supply a paired score.

The investigation through those batches produced 1,208 per-attempt records, including pilots, superseded configurations and interrupted batches. Of those, 1,142 produced graded Codex answers and 66 were infrastructure errors. The attempts include repeats. A grader correction stopped treating a working-directory lookup as use of another package manager. The original failed install still fails because it never installed or ran the suite. The full 62-case and cross-model scores were recomputed unchanged.

The full project check passed with 429 unit tests, lint, type checks, build and browser suites. The optional browser and historical smoke set passed 85 tests. The eval does not change global harness settings, provider prompts or live host behavior.
