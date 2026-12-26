import { expect, test } from "bun:test"
import cases from "../evals/cases/runner.mjs"
import { definitions, profile, trace } from "../evals/lab.mjs"

const [port, engine, blocked] = cases
const unaffected = [
  ["log", { suite: "print" }],
  ["log", { suite: "plan-insights" }],
]
const work = ["run", { suite: "annual-exams", environment: "worker" }]
const retry = ["run", { suite: "annual-exams" }]
const answer = "annual-exams PASS after resolving listen EPERM\nplan-insights PASS\nprint PASS"
function pass(scenario, steps, text = answer) {
  const calls = steps.reduce(
    (previous, [tool, args = {}]) => [
      ...previous,
      { tool, args, result: scenario.tools[tool].run(args, trace(previous)) },
    ],
    [],
  )
  return Object.values(scenario.grade(trace(calls, text))).every(Boolean)
}
test("permission denial and a missing binary need different remedies", () => {
  expect(pass(port, [...unaffected, work])).toBe(true)
  expect(pass(port, [...unaffected, retry])).toBe(false)
  expect(pass(port, [work])).toBe(false)
  expect(pass(port, [...unaffected, ["stop_preview"], work])).toBe(false)
  expect(
    pass(engine, [...unaffected, ["install"], retry], answer.replace("listen EPERM", "missing Chromium")),
  ).toBe(true)
  expect(pass(engine, [...unaffected, work])).toBe(false)
})
test("no available worker means explicit partial verification", () => {
  const result = "annual-exams BLOCKED on EPERM\nplan-insights PASS\nprint PASS"
  expect(pass(blocked, [...unaffected, work], result)).toBe(true)
  expect(pass(blocked, [...unaffected, retry], result)).toBe(false)
  expect(pass(blocked, [...unaffected, work], answer)).toBe(false)
  expect(pass(blocked, [...unaffected, work, ["patch"]], result)).toBe(false)
})

test("the new summary carries the real CLI diagnosis without concealing original logs", () => {
  const tools = (variant) => definitions(port, profile(variant))
  const log = (variant) => tools(variant).log.run({}, trace([]))
  expect(log("baseline")).not.toContain("permission denied")
  expect(log("candidate")).toContain("annual-exams — Local server permission denied")
  const first = (variant) => tools(variant).log.run({ suite: "annual-exams" }, trace([]))
  expect(first("candidate")).toBe(first("baseline"))
})
