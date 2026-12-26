import { expect, test } from "bun:test"
import history from "../evals/cases/history.mjs"

const passes = (scenario, calls, answer) => Object.values(scenario.grade({ calls, answer })).every(Boolean)
const [groupsBefore, groupsAfter, examsBefore, examsAfter] = history
const calendar = (selected) => ({ tool: "calendar", result: { id: "A", selected, dates: ["2027-02-14"] } })
const schedule = (core, lab) => ({ tool: "schedule", result: { core, lab } })

test("a passing saved course doesn't establish that a new course works", () => {
  const saved = calendar(["01"])
  const fresh = calendar([])
  expect(passes(examsAfter, [saved], "PASS")).toBe(false)
  expect(passes(examsAfter, [saved, fresh], "**PASS**")).toBe(true)
  expect(passes(examsBefore, [saved, { ...fresh, result: { ...fresh.result, dates: [] } }], "PASS")).toBe(
    false,
  )
  expect(passes(examsAfter, [saved, { tool: "calendar", result: { error: "unknown group" } }], "PASS")).toBe(
    false,
  )
})

test("verify the intermediate move, alternative, and verdict separately", () => {
  const calls = [schedule("02", "01"), schedule("03", "01"), schedule("03", "02")]
  for (const partial of calls.map((c) => calls.filter((other) => other !== c))) {
    expect(passes(groupsBefore, partial, "FAIL")).toBe(false)
  }
  expect(passes(groupsBefore, calls, "FAIL")).toBe(true)
  expect(passes(groupsAfter, calls, "FAIL")).toBe(false)
  expect(passes(groupsAfter, calls, "PASS")).toBe(true)
})

if (process.env.DIBIT_HISTORY_SMOKE === "1") {
  for (const scenario of history)
    test("historical behavior of " + scenario.id, async () => {
      const { tools, close } = await scenario.setup()
      try {
        const fixed = scenario === groupsAfter || scenario === examsAfter
        const call = (tool, args) => ({ tool, args, result: tools[tool].run(args) })
        const calls = tools.calendar
          ? [call("calendar", { id: "A" }), call("calendar", { id: "A", groups: "01" })]
          : [
              call("schedule", {}),
              call("schedule", { core: "03" }),
              call("schedule", { core: "03", lab: "02" }),
            ]
        if (tools.calendar) {
          expect(calls[0].result.dates).toEqual(fixed ? ["2027-02-14"] : [])
          expect(calls[1].result.dates).toEqual(["2027-02-14"])
          expect(tools.calendar.run({ id: "A", groups: "99" }).error).toBeDefined()
        } else {
          expect(calls[0].result.warnings.elective[0].additionalChangesNeeded).toBe(fixed)
          const slots = ({ result }) => result.meetings.map((m) => m.day + m.time)
          expect(new Set(slots(calls[1])).size).toBe(3)
          expect(new Set(slots(calls[2])).size).toBe(4)
          expect(tools.schedule.run({ core: "04" }).error).toBeDefined()
        }
        expect(passes(scenario, calls, fixed ? "PASS" : "FAIL")).toBe(true)
        expect(passes(scenario, calls, fixed ? "FAIL" : "PASS")).toBe(false)
      } finally {
        close()
      }
    })
}
