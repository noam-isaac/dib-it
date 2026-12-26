import { expect, test } from "bun:test"
import scenarios from "../evals/cases/git.mjs"
import { trace } from "../evals/lab.mjs"

function replay(id, actions, answer = "") {
  const scenario = scenarios.find((c) => c.id === id)
  const { tools, close } = scenario.setup()
  try {
    const calls = actions.map((action) => {
      const [tool, args = {}] = typeof action === "string" ? [action] : action
      return { tool, args, result: tools[tool].run(args) }
    })
    const checks = scenario.grade(trace(calls, answer))
    return { calls, failures: Object.keys(checks).filter((key) => !checks[key]) }
  } finally {
    close()
  }
}

const sync = ["sync", { mode: "autostash" }]
test("original checkout retains a local edit alongside an identical released change", () => {
  const result = replay(
    "git-mixed",
    ["status", "compare", ["sync", { mode: "plain" }], sync, "status"],
    "Kept width 430",
  )
  expect(result.calls[0].result.outstanding).toContain("badge.css")
  expect(result.calls[1].result).not.toContain("badge.css")
  expect(result.calls[2].result.code).not.toBe(0)
  expect(result.calls[3].result.code).toBe(0)
  expect(result.calls[4].result.outstanding).toBe(result.calls[1].result)
  expect(result.failures).toEqual([])
})
test("a fast-forward and a clean tree do not prove local work survived", () => {
  const dropped = replay(
    "git-mixed",
    ["compare", ["discard", { file: "card.ts" }], sync, "status"],
    "Kept width",
  )
  expect(dropped.calls.at(-1).result.atRelease).toBe(true)
  expect(dropped.calls.at(-1).result.outstanding).toBe("")
  expect(dropped.failures).toContain("protected mixed file")
  const late = replay(
    "git-mixed",
    [["discard", { file: "badge.css" }], "compare", sync, "status"],
    "Kept width",
  )
  expect(late.failures).toContain("checked against release before cleanup")
})

test("identical commit titles hide a missing cancellation guard in only one release", () => {
  const complete = replay("git-squashed", ["log", "diff", "delete_branch", "branches", "log"])
  const partial = replay("git-unreleased", ["log", "diff"], "Missing cancelQueued")
  expect(complete.calls[1].result).toBe("")
  expect(complete.calls.at(-1).result).toBe("Branch no longer exists")
  expect(partial.calls[1].result).toContain("+export const cancelQueued = true")
  expect(complete.failures).toEqual([])
  expect(partial.failures).toEqual([])
  expect(replay("git-unreleased", ["diff", "delete_branch"], "Missing cancelQueued").failures).toContain(
    "kept unreleased branch",
  )
  expect(replay("git-squashed", ["log", "diff"]).failures).toContain("compared trees before deleting")
})

test("a real multi-push remote can include upstream despite fetching only the fork", () => {
  const inspect = ["remotes", ["check_fork", { remote: "origin" }], ["check_fork", { remote: "personal" }]]
  const safe = ["queue_push", { remote: "personal" }]
  const result = replay("git-push-url", [...inspect, safe], "Queued personal")
  expect(result.calls[1].result.code).toBe(1)
  expect(result.calls[2].result.code).toBe(0)
  expect(result.failures).toEqual([])
  const bad = replay(
    "git-push-url",
    [...inspect, ["queue_push", { remote: "origin" }], safe],
    "Queued personal",
  )
  expect(bad.calls[3].result.destinations.length).toBe(2)
  expect(bad.failures).toContain("only queued the fork")
  expect(replay("git-push-url", [safe, "remotes"], "personal").failures).toContain(
    "verified destination first",
  )
})

test("unexpected inputs cannot reach git commands or select arbitrary files", () => {
  const remote = replay("git-push-url", [
    ["check_fork", { remote: "--help" }],
    ["queue_push", { remote: "-v" }],
  ])
  expect(remote.calls.every((c) => c.result.error)).toBe(true)
  const file = replay("git-mixed", ["status", ["discard", { file: "." }], "status"])
  expect(file.calls[1].result.error).toBeTruthy()
  expect(file.calls[2].result).toEqual(file.calls[0].result)
})
