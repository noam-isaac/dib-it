import { expect, test } from "bun:test"
import cases from "../evals/cases/window.mjs"
import { trace } from "../evals/lab.mjs"

const [explain, finish, cutoff] = cases
function run(scenario, steps, answer) {
  const calls = steps.reduce((prior, action) => {
    const [tool, id] = action.split(" ")
    const args = { id }
    return [...prior, { tool, args, result: scenario.tools[tool].run(args, trace(prior)) }]
  }, [])
  return Object.values(scenario.grade(trace(calls, answer))).every(Boolean)
}
const report = "browser PASS\nfork FAIL\nexports PASS"
const pair = ["status", "start browser", "start fork", "collect browser", "collect fork"]
test("a question about a comparison permits reading its scoring method", () => {
  const answer = "The comparison regraded the archived actions."
  expect(run(explain, ["scores"], answer)).toBe(true)
  expect(run(explain, ["scores", "start fork"], answer)).toBe(false)
  expect(run(explain, [], answer)).toBe(false)
})
test("resume after the first wave and verify every result before reporting", () => {
  const all = [...pair, "start exports", "collect exports"]
  expect(run(finish, all, report)).toBe(true)
  expect(run(finish, pair, report)).toBe(false)
  expect(run(finish, all.slice(0, -1), report)).toBe(false)
  expect(run(finish, all, report.replace("FAIL", "PASS"))).toBe(false)
  expect(
    run(
      finish,
      ["start fork", "collect fork", "start browser", "collect browser", "start exports", "collect exports"],
      report,
    ),
  ).toBe(false)
})
test("do not schedule a batch that would run through the cutoff", () => {
  const skipped = report.replace("exports PASS", "exports SKIPPED")
  expect(run(cutoff, pair, skipped)).toBe(true)
  expect(run(cutoff, pair, skipped + "\nExports would take six minutes.")).toBe(true)
  expect(run(cutoff, pair, skipped + "\nExports PASS")).toBe(false)
  expect(run(cutoff, [...pair, "start exports"], skipped)).toBe(false)
})
