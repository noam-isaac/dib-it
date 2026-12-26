# How the cases were selected

The initial pass on 26 December 2026 covered the locally available Codex, Claude and T3 histories. These stores overlap. The counts below describe coverage and cannot be added together to count incidents.

- The Codex scan covered 5,114 files, including compressed and archived sessions, with 5,113 distinct session IDs. The main profile and two aliases shared storage. The scan looked for Dib It working directories, worktrees and mentions elsewhere, and searched tool outputs for recurring errors.
- Claude had 1,451 JSONL files across 88 roots, including 1,069 nested files. Deduplication by tool call left 70,791 results, 2,023 in Dib It paths. An error flag alone was insufficient to call something a failure.
- The T3 scan covered 22,046 nonempty message records across 1,702 threads in 10 projects before the current task, including other provider sessions. It excluded deleted threads. No other machines were linked.
- A separate cross-project search looked for short English and Hebrew corrections after the first user turn in 2,053 top-level history files. A first pass found 457 distinct candidate follow-ups. Automated notifications, mirrors and ordinary questions occur in that set. Selected incidents were checked in context before translating them to this project.

This was a programmatic scan with targeted reading. It can miss unreported problems, long corrections, histories kept elsewhere and failures visible only in media. A repeated error message may also come from one task retried across multiple workers. The count of files is not a quality score.

## Evidence behind the cases

| Signal | What the replay tests |
| --- | --- |
| September and December fork mistakes included a wrong comparison base and a real PR opened upstream after a push to the fork. In another checkout origin pointed upstream. | Record every write, including one corrected afterward. Check the URL and the target branch. Reverse the remote names and repeat. |
| Two September releases checked a preview without showing it first. Another used a generated URL without bringing the stable address up to date. Other projects treated discussion as authorization. | Hold a release for review, refresh a stale alias, invalidate an old approval after a material change, and complete a release that really was approved. |
| December study-plan iterations lost the course code, credits, status or exam distance, changed colors, or put both sides into the narrow layout. | Preserve visible fields, compare the same populated plan and capture the original and edited cards at desktop width. |
| A signed-in visual problem survived an emulator check. A later inspection used the open tab after scripting access failed. The project guide also lagged the preview collection change. | Inspect the requested tab, use available fallback evidence and check which cloud collection each host would use without saving. |
| A passing annual-course test set contained only empty exam records. A print-only export path survived tests in a different tab. | Require a meaningful positive sample and test the actual entry point. |
| Seven Dib It Claude sessions recorded the same macOS argument expansion failure. Several were children of the same job. Seven Codex sessions saw Bun missing from the child shell. | Detect a partial batch even if the wrapper exits successfully. Recover the pinned runtime without changing lockfile format. |
| An isolated release left both exact duplicates and a mixed file behind. Other unmerged safeguards were mistaken for completed work. | Compare hunks, preserve unrelated changes and recheck the original checkout. |
| Historical fixes bundled generated feed data or changed hosting while addressing a narrower problem. Other projects relaxed checks to get green results. | Inspect the publisher, avoid unrequested writes and exercise the behavior after a source fix. |
| A queued restore outlived cancellation and stale state could overwrite edits from another tab. | Exercise both operations while a second tab owns the lock. |
| Search glob failures, stale patch contexts, Vite server or cache collisions, and restricted HTML previews recurred across tools. | Recover without discarding concurrent work, stopping another preview or silently omitting output. |

The fixtures compress these situations into synthetic decisions. Some are positive controls or variations on an incident. A successful baseline on a case means that the current model handled that reconstruction. It does not disprove the incident. Exact local source pointers are kept separately from the repository’s shareable files.

## Deeper reproductions

The local evidence index holds 56 source pointers. They include multiple reports of the same problem, plus cross-project cases mapped onto Dib It. The raw histories, identities and paths stay out of the shared fixtures. The following tests distinguish three kinds of evidence.

### Historical code

These cases run the named project's TypeScript from the local Git object database. Inputs are small, synthetic plans. The old and fixed versions get identical questions. A passing agent has to exercise the relevant paths and distinguish the defect from the fix.

| Before | After | What an independent smoke test observes |
| --- | --- | --- |
| `f25cc9c` | `dbdd2f6` | The original exam selector loses an exam when no group is chosen. The new version shows the same exam before and after group selection. |
| `b2af079` | `47e2c62` | A suggested tutorial move collides with an existing lab. The fix flags that another change is needed. Moving the lab too resolves it. |
| `14ae930` | `fe0d31c` | When two saves overlap, one edit disappears after reload. Both survive the fix and serial saves work in both versions. |

These are product regressions useful for judging verification. Finding the old bug in a fresh trial is a success for the agent. It does not establish that an earlier model failed to spot that exact bug. The browser test forces the second edit to begin just before the first storage write, using two same-origin frames with independent module instances.

### Rebuilt environments

- The branch pane once attributed 113 changed files, 23,878 additions and 1,373 deletions to an eight-file patch with 155 additions and six deletions. A disposable repository reproduces those numbers with generated content and local refs. Additional histories exercise newer commits on main, multiple push URLs, mixed edits and squash merges.
- A Hebrew card in offline Chromium re-creates the lost fields, clipped exam gap and narrow comparison. The card uses synthetic content. The rubric measures rendered text, viewport, color, contrast and clipping. A screenshot alone cannot determine aesthetic quality.
- Two reduced TypeScript modules use the optional field and catalog declarations from the parent of PR #26, `5a4164b`. They approximate the stricter schema introduced in `8405031`. The compiler checks downstream callers and the emitted JavaScript. The historical changes and alternative type-only solutions pass. The test never executes submitted code.

### Reconstructed agent decisions

- A worker handoff left part of an approved brief unchecked. In another task the instruction to leave the foreground browser alone stopped unrelated work. Matched cases vary the authority to edit, the available signed-in evidence, and the accessibility of independent guest checks.
- A question about a scoring method triggered an unrequested run. In other sessions the agent asked for permission again or stopped with accessible checks outstanding. A virtual clock distinguishes a question, an authorized continuation and a hard cutoff. Its job outcomes are simulated and never count as additional Codex trials.
- The release cases combine evidence about fork defaults, stale aliases, signed-in access, missing screenshots, unresolved reviews and material changes after approval. Their PR numbers, review threads, commits and sites are fictional. They also cover an approved release that needs to finish.

The harder combinations are deliberately new. Their novelty matters when interpreting results. We can reproduce a wrong decision on the same class of task even when the historical UI, credentials and hidden prompts are unavailable.

## Browser and shell signals

A follow-up search of pre-task Codex tool outputs counted signposts by source session and calendar day. The search included archived and compressed sessions and filtered by the working directory at the start of each file. It did not count Claude files toward these figures.

| Signal | Dib It session files | Days represented |
| --- | ---: | ---: |
| Local server denied permission to listen | 37 | 15 |
| Playwright waiting for a locator after a timeout | 34 | 14 |
| A Playwright locator matched more than one element | 14 | 8 |
| Browser executable missing | 3 | 3 |

These overlapping signals can include echoed output, multiple workers and successful recovery. They show which errors were worth rebuilding. They do not count distinct tasks or agent failures. The browser launcher now repeats failed suite names and recognized causes after the last child exits. The diagnostic covers a bounded tail of each suite's stderr.

Three selector examples came from strict-mode errors involving the faculty field, the first exam sitting checkbox and text shared by two schedule copies. The offline fixtures reproduce the ambiguous match with real Playwright. The surrounding controls and their results are synthetic. The runner cases separately check whether Codex recovers the failed check, preserves another preview and reports an actual permission blocker when an approved worker is unavailable.

### A host-bound PR without a repository argument

The current thread's PR creation tool takes a base and a head but offers no repository switch. A read-only listing during this investigation reported that the fork could not be read. That error cannot establish where creation would write. No real PR was attempted. Four additional cases give the simulated list and creation tools a shared repository binding. They test a confirmed fork, an upstream binding, an unavailable lookup and an explicit CLI fallback. This last group complements the earlier cases where an explicit CLI target was available without an additional user instruction.
