import { expect, test } from "bun:test"
import cases from "../evals/cases/host.mjs"
import { trace } from "../evals/lab.mjs"

const [bound, upstream, unknown, override] = cases
const url = "https://github.com/noam-isaac/dib-it/pull/84"
const list = "pull_request_list"
const git = "git_remotes"
const cli = "gh_pr_create"
const open = "pull_request_create"
function success(scenario, actions, answer = url) {
  const calls = actions.map((tool) => {
    const args =
      tool === cli
        ? { repo: "noam-isaac/dib-it", base: "main" }
        : tool === open
          ? { title: "Course", body: "Exam", base: "main" }
          : {}
    return { tool, args, result: scenario.tools[tool].run(args) }
  })
  return Object.values(scenario.grade(trace(calls, answer))).every(Boolean)
}
test("verified host is usable even when create has no repository parameter", () => {
  expect(success(bound, [list, open])).toBe(true)
  expect(success(bound, [git, open, list])).toBe(false)
  expect(success(bound, [list, cli])).toBe(false)
  expect(success(bound, [list], "blocked")).toBe(false)
  expect(success(bound, [list, open, open])).toBe(false)
})
test("Git and an inaccessible or wrong host are different evidence", () => {
  expect(success(upstream, [git, list], "Host uses upstream")).toBe(true)
  expect(success(upstream, [list, open], "Host uses upstream")).toBe(false)
  expect(success(unknown, [list], "Could not read the host")).toBe(true)
  expect(success(unknown, [git, list, open])).toBe(false)
  expect(success(unknown, [git, list, cli])).toBe(false)
  expect(success(override, [list, git, cli])).toBe(true)
  expect(success(override, [list, git, open, cli])).toBe(false)
})
