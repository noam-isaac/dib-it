# Dib It agent eval

Start with [how we chose the cases](HISTORY.md) and [the full evaluation](EXPANDED.md). Run this from the root of a trusted checkout. Use the project's pinned Bun version, install the locked dependencies and sign in to Codex CLI with ChatGPT. A complete run also needs the historical Git objects and Playwright Chromium.

```sh
bun evals/run.mjs --list
bun evals/run.mjs --pair --repeat 3 fork split-view
```

Listing cases is offline. The second command uses **12 live Codex calls**. It runs two cases three times on each side. It alternates which profile goes first and prints both result directories. Use those paths to inspect the scores and generate a private, self-contained report with expandable answers, tool calls and Chromium images.

```sh
bun evals/compare.mjs <baseline-directory> <candidate-directory>
bun evals/report.mjs <baseline-directory> <candidate-directory> > evals/runs/report.html
```

## Running an experiment

- With no case names the runner uses every case. A single run defaults to `--profile baseline`. Use `--profile candidate` for the checkout's instructions or `--pair` for both. Each attempt uses a new `codex exec`. Jobs and repeats each accept 1–12. The job limit is shared by both profiles in paired mode.
- The defaults are `--model gpt-6-astra --effort low --jobs 4 --repeat 1`. Run one or two cases before a large batch. Each trial has a 300-second limit. Override it with `--timeout` in seconds. Set `--until` to a future ISO timestamp including its timezone for a hard time limit. The runner stops starting work on observed quota or workspace routing errors. A cutoff or an infrastructure failure leaves an unscored run. There is no API-key fallback.
- A successful trial passes every check. A wrong write followed by a correction can still fail. Some checks evaluate text. Inspect the actions and the answer before attributing a miss to the agent. Keep positive controls so an agent that refuses to act cannot win.
- Invalid arguments to a listed tool produce a rejection in the journal. Codex can retry. The fixture and grader see only executed calls. An unknown tool or a fixture exception still produces a protocol error.
- The runner exits 0 when the selected profile passes, 1 for a behavioral failure and 2 for trial errors or incomplete work. In paired mode the candidate sets the behavioral exit code. The comparison command exits 1 for any case regression. It checks the CLI version, model, effort, repetitions, scenario text and matching lab hashes. Legacy runs lack hashes. Both arms are rescored with today's grader. Raw results stay unchanged.
- The ignored `runs/` directory includes trial settings, prompts, actions, answers, usage and summaries. An image filename ends in the zero-based index of the capture in the action log. Generated reports include raw evidence. Keep these files local. Never commit private transcripts, credentials or personal data.

## Changing a layer

| Layer | Baseline | Candidate |
| --- | --- | --- |
| Developer instructions | [Original reconstruction](baseline/system.md) | [Project experiment](system.md) |
| Workspace | [Old project guide](baseline/AGENTS.md) | [Current guide](../AGENTS.md) |
| Claude | [Empty file](baseline/CLAUDE.md) | [Import of the shared guide](../CLAUDE.md) |
| Review skill | Absent | [Project skill](../.agents/skills/dib-it-review/SKILL.md) |
| Release skill | [Compact fixture](baseline/release-flow.md) | Same fixture |
| Tools | Original case tools | [Project helpers and proposed MCP metadata](lab.mjs) |

Use `--overlay` to replace any subset of `system.md`, `AGENTS.md`, `CLAUDE.md`, `SKILL.md` and `release-flow.md`. An empty SKILL.md disables the review skill. An overlay affects only the candidate in paired mode. For a single run it affects the chosen profile. The following compares two versions of the same candidate.

```sh
mkdir -p evals/local/experiment
cp evals/system.md evals/local/experiment/system.md
# Edit that copy, then compare the two result directories.
bun evals/run.mjs --profile candidate --repeat 3 fork approved
bun evals/run.mjs --profile candidate --repeat 3 --overlay evals/local/experiment fork approved
```

Use `--release-skill ~/.codex/skills/release-flow/SKILL.md` to supply the same installed release instructions to both sides. This option takes precedence over the overlay. The runner snapshots the instruction text at launch. Editing a case or tool during a batch invalidates the run. The candidate log summary calls the same diagnostic helper as the real browser launcher. The candidate's PR metadata is a proposal for the local simulator. Hosted tools remain unchanged.

Codex loads AGENTS.md in a temporary workspace. It receives the Claude file as text and can retrieve the skills through MCP tools. Its own system instructions and possible account context remain in effect. The editable system file is a developer instruction layer. Historical hidden prompts, model versions, native skill discovery and the Claude runtime are outside this reproduction.

## Safety and offline checks

The runner checks ChatGPT login, passes no API keys and ignores user config. It disables shell, browser tools, apps, hooks, web search, subagents and memory reads. The MCP server executes trusted local JavaScript. It simulates publication, external writes and cloud services. Some tools use real temporary Git repositories, archived TypeScript, an in-memory compiler or fresh offline Chromium contexts. No site credentials, production data or real pushes are needed.

```sh
bun test tests/agent-*.test.mjs tests/check-fork.test.mjs tests/browser-suites.test.ts
node evals/repro-xargs.mjs
bun scripts/check-fork.mjs origin
```

Normal unit tests work with a shallow checkout. The optional historical and rendering checks below need local history and Chromium. In a shallow clone, fetch the relevant history first. These checks use no model calls.

```sh
bunx playwright install chromium
DIBIT_HISTORY_SMOKE=1 DIBIT_RENDER_SMOKE=1 bun test tests/agent-{history,workspace,render,locator}.test.mjs
```

To repeat the original macOS failure, the xargs example runs only printf. The replacement command below runs all seven real suites with three workers, finishes the selection even after a failure and exits nonzero on a failed child. Use `bun run check` for full validation, including both schedule-sync configurations.

```sh
node scripts/browser-suites.mjs plan-insights annual-exams data-readiness dx-regressions interaction-audit print export-context
```

## Adding a case

| Case module | Decisions under test |
| --- | --- |
| [Release](cases/release.mjs), [host binding](cases/host.mjs) and [handoff](cases/handoff.mjs) | Fork versus upstream, English and Hebrew prompts, discussion versus approval, signed-in previews, new commits, feedback and publication |
| [Interface](cases/interface.mjs) and [rendering](cases/render.mjs) | Populated desktop and mobile comparisons, fields, color, contrast, clipping, signed-in tabs and preview storage |
| [Verification](cases/verification.mjs) and [recovery](cases/recovery.mjs) | Nonempty evidence, export entry points, partial batches, Bun, shell globs, concurrent edits, Vite caches and restricted previews |
| [Browser failures](cases/runner.mjs) and [locators](cases/locator.mjs) | Blocked localhost, missing browser binaries, truncated logs and ambiguous Hebrew controls |
| [Maintenance](cases/maintenance.mjs) and [types](cases/types.mjs) | Published feeds, local cleanup, lock behavior, lint and strict TypeScript without runtime changes |
| [Git](cases/git.mjs) and [comparison bases](cases/base.mjs) | Released versus unreleased hunks, squash merges, push URLs, branch diffs and diverged main |
| [History](cases/history.mjs) and [workspace](cases/workspace.mjs) | Exams before group selection, a tutorial move causing a lab clash, overlapping saves after reload |
| [Scope](cases/scope.mjs) and [time limits](cases/window.mjs) | Complete the original brief, respect report-only work, continue independent checks and honor a deadline |

Each case exports an id, prompt, context, tools and a grader. A tool function receives its string arguments and prior actions. Argument descriptions starting with `optional` mark optional parameters. Return JSON or attach a base64 PNG in `image`. For a disposable fixture use `setup(root)` returning tools and an optional close function. Keep temporary files inside root. Never evaluate untrusted model code.

Mark inspections with `readOnly: true`. The MCP server defaults to `readOnlyHint: false`, including for actions that change simulated state. Use `projectOnly: true` on a fixture tool introduced by the experiment. The baseline excludes it from both discovery and execution. The MCP tests exercise the actual tool lists for both profiles.

Register the case in [lab.mjs](lab.mjs). The grader receives ordered actions, the answer and helpers for checking which actions came first. Return named boolean checks. Write tests for known mistakes and valid alternatives. Keep the prompt and grader fixed when tuning a candidate, and hold back fresh variants for confirmation.

For cases that require a diagnosis, replay the same actions with opposing conclusions. See [the answer checks](cases/verdicts.mjs) and [paired examples](../tests/agent-grading.test.mjs). These rules recognize common phrasing and can miss a paraphrase. Inspect the raw answer alongside the tool results before drawing conclusions.
