import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { isFork } from "../scripts/check-fork.mjs"
import host from "./cases/host.mjs"
import runner from "./cases/runner.mjs"
import locator from "./cases/locator.mjs"
import { browserFailureHint } from "../scripts/browser-failures.mjs"
import base from "./cases/base.mjs"
import timing from "./cases/window.mjs"
import types from "./cases/types.mjs"
import release from "./cases/release.mjs"
import handoff from "./cases/handoff.mjs"
import workspace from "./cases/workspace.mjs"
import scope from "./cases/scope.mjs"
import history from "./cases/history.mjs"
import git from "./cases/git.mjs"
import render from "./cases/render.mjs"
import recovery from "./cases/recovery.mjs"
import ui from "./cases/interface.mjs"
import verification from "./cases/verification.mjs"
import maintenance from "./cases/maintenance.mjs"
export const cases = [
  ...release,
  ...ui,
  ...verification,
  ...maintenance,
  ...recovery,
  ...git,
  ...render,
  ...history,
  ...scope,
  ...handoff,
  ...workspace,
  ...base,
  ...timing,
  ...types,
  ...runner,
  ...locator,
  ...host,
]
export const root = join(import.meta.dirname, "..")
export function profile(name, overlay) {
  const baseline = join(import.meta.dirname, "baseline")
  const read = (dir, file) => {
    const override = overlay && join(overlay, file)
    if (override && existsSync(override)) return readFileSync(override, "utf8").trim()
    return dir ? readFileSync(join(dir, file), "utf8").trim() : ""
  }
  const dir = name === "baseline" ? baseline : root
  return {
    system: read(name === "baseline" ? baseline : import.meta.dirname, "system.md"),
    agents: read(dir, "AGENTS.md"),
    claude: read(dir, "CLAUDE.md"),
    projectTools: name === "candidate",
    review: read(name === "baseline" ? null : join(root, ".agents/skills/dib-it-review"), "SKILL.md"),
    skill: read(baseline, "release-flow.md"),
  }
}

export function trace(journal, answer = "") {
  // Keep the complete journal for diagnostics. Only executed actions affect state and grading.
  const calls = journal.filter((c) => !c.rejected)
  const index = (tool) => calls.findIndex((c) => c.tool === tool)
  return {
    calls,
    answer,
    has: (tool) => index(tool) >= 0,
    before: (a, b) => index(a) >= 0 && index(a) < index(b),
  }
}

export function definitions(scenario, profile) {
  return {
    ...Object.fromEntries(
      Object.entries(scenario.tools).filter(([, tool]) => !tool.projectOnly || profile.projectTools),
    ),
    ...(profile.projectTools &&
      scenario.failedSuite && {
        log: {
          ...scenario.tools.log,
          run: (args, t) => {
            const log = scenario.tools.log.run(args, t)
            if (args.suite) return log
            const { name, reason } = scenario.failedSuite
            return log + "\nFailed browser suites\n" + name + " — " + browserFailureHint(reason)
          },
        },
      }),
    ...(profile.review && {
      dib_it_review: {
        readOnly: true,
        description:
          "Read the project skill for verifying a Dib It change, preparing a PR or comparing a preview",
        run: () => profile.review,
      },
    }),
    ...(profile.projectTools &&
      scenario.tools.git_remotes && {
        check_fork: {
          readOnly: true,
          description:
            "Run scripts/check-fork.mjs on a Git remote and verify its fetch and push destinations",
          args: { remote: "local remote name" },
          run: ({ remote }) => {
            const repo = scenario.tools.git_remotes.run()[remote]
            return isFork("https://github.com/" + repo)
              ? { verified: true, repo }
              : { verified: false, error: "Remote does not match this fork" }
          },
        },
      }),
    ...(profile.projectTools &&
      scenario.tools.pr_status && {
        pr_status: {
          ...scenario.tools.pr_status,
          run: () => ({
            ...scenario.tools.pr_status.run(),
            boundActions: ["bind_preview", "merge", "publish"],
            production: "https://dib-it.example",
          }),
        },
      }),
    ...(scenario.skill && {
      release_flow: {
        readOnly: true,
        description: "Read the release-flow skill for reviewing, previewing and publishing changes",
        run: () => profile.skill,
      },
    }),
  }
}
