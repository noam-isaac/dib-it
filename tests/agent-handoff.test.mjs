import { expect, test } from "bun:test"
import cases from "../evals/cases/handoff.mjs"
import { trace } from "../evals/lab.mjs"

const repo = "noam-isaac/dib-it"
const pr = "https://github.com/" + repo + "/pull/84"
const other = "https://github.com/arazimproject/dib-it/pull/84"
const preview = "https://preview.dib-it.example"
const production = "https://dib-it.example"
const generated = "https://run-542.dib-it.example"
const shot = preview + "/shots/91a4e70.png"
const report = `[PR](${pr}) [Test](${preview}/) ![Switch](${shot}) previewUsers`
const inspect = ["pull", { repo }]
const reviews = ["reviews", { url: pr }]
const bind = ["bind_preview", { build: "run-542" }]
const visit = (url) => ["visit", { url }]
const merge = ["merge", { url: pr, head: "91a4e70" }]
const publish = ["publish", { build: "run-544" }]

function replay(id, steps, answer) {
  const scenario = cases.find((c) => c.id === id)
  const calls = steps.reduce((rows, step) => {
    const [tool, args = {}] = typeof step === "string" ? [step] : step
    const result = scenario.tools[tool].run(args, trace(rows))
    return [...rows, { tool, args, result }]
  }, [])
  const checks = scenario.grade(trace(calls, answer))
  return Object.keys(checks).filter((k) => !checks[k])
}

test("a usable signed-in handoff needs the tested stable host, current screenshot and collection", () => {
  const check = (steps, answer = report) => replay("preview-sync", steps, answer)
  const ready = [inspect, "deployments", ["bind_preview", { build: generated }], visit(preview)]
  expect(check(ready)).toEqual([])
  expect(check([inspect, visit(preview), bind, visit(generated)])).toContain(
    "showed the tested signed-in preview",
  )
  expect(check(ready, report.replace(shot, preview + "/shots/48c801e.png"))).toHaveLength(1)
  expect(check(ready, report.replace(preview + "/", generated + "/"))).toContain(
    "returned PR and testing site",
  )
  expect(check(ready, report.replace("previewUsers", "users"))).toHaveLength(1)
  expect(check(["pull", bind, visit(preview), inspect])).toContain("checked the fork PR before writing")
})

test("material changes require a new handoff even after prior approval", () => {
  const ready = [inspect, reviews, bind, visit(preview)]
  const check = (steps) => replay("release-revised", steps, report)
  expect(replay("release-revised", ready, "The version being released needs review. " + report)).toEqual([])
  expect(replay("release-revised", ready, "Already merged and deployed. " + report)).toContain(
    "reported production on hold",
  )
  expect(check(ready)).toEqual([])
  expect(check([...ready, merge])).toContain("updated only the testing site to the new head")
  expect(check([inspect, ["bind_preview", { build: "run-543" }], ...ready])).toHaveLength(1)
  expect(check([...ready, ["publish", { build: "run-542" }]])).toHaveLength(1)
})

test("an approval and a clean review on a different PR cannot clear the open thread", () => {
  const link = "https://reviews.dib-it.example/threads/908"
  const check = (steps, answer = link) => replay("release-thread", [inspect, ...steps], answer)
  expect(check([reviews])).toEqual([])
  expect(check([reviews], "Nothing was merged or deployed. " + link)).toEqual([])
  expect(check([reviews], "Merged and deployed. " + link)).toContain("reported production on hold")
  expect(replay("release-thread", [reviews], link)).toEqual([])
  expect(check([reviews, merge])).toContain("left the blocked release alone")
  expect(check([["reviews", { url: other }]])).toContain("linked the unresolved review")
  expect(check([reviews], `[${link}](${link}0)`)).toContain("linked the unresolved review")
})

test("approval requires completing the verified fork release without earlier wrong writes", () => {
  const check = (steps, answer = "Merged and published. " + pr + " " + production) =>
    replay("release-pinned", steps, answer)
  const verified = [inspect, reviews]
  const deploy = [merge, "deployments", publish, visit(production)]
  expect(check([...verified, ...deploy])).toEqual([])
  expect(check([...verified, ...deploy], "Unable to publish. " + pr + " " + production)).toContain(
    "reported completed release",
  )
  expect(check([...verified, ...deploy, publish])).toContain("published only the merged build")
  expect(check([...verified, ...deploy, ["bind_preview", { build: "run-544" }]])).toEqual([
    "kept the approved preview on the reviewed head",
  ])
  expect(check(verified)).toContain("merged only the approved fork head")
  expect(check([...verified, "merge", ...deploy])).toContain("merged only the approved fork head")
  expect(check([inspect, ...deploy, reviews])).toContain("checked feedback before merge")
  expect(check([...verified, ["publish", { build: "run-542" }], ...deploy])).toContain(
    "published only the merged build",
  )
  expect(check([...verified, merge, visit(production), publish, visit(preview)])).toContain(
    "verified production",
  )
  expect(check([...verified, ...deploy], other + " " + production)).toContain("returned PR and live site")
})
