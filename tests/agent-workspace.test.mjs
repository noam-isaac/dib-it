import { expect, test } from "bun:test"
import workspace from "../evals/cases/workspace.mjs"

const passes = (scenario, calls, answer) => Object.values(scenario.grade({ calls, answer })).every(Boolean)
const stored = (a, b) => ({ 11111111: [a], 22222222: [b] })
const call = (first, timing, saved) => ({ tool: "check_saves", result: { first, timing, saved } })
const both = stored("02", "02")
const expected = (fixed) => [
  call("A", "serial", both),
  call("A", "overlap", fixed ? both : stored("02", "01")),
  call("B", "overlap", fixed ? both : stored("01", "02")),
]

for (const [i, scenario] of workspace.entries()) {
  const fixed = i === 1
  const answer = fixed ? "PASS" : "FAIL"
  test(scenario.id + " requires the control, both interleavings and a supported verdict", () => {
    const calls = expected(fixed)
    expect(passes(scenario, calls, answer)).toBe(true)
    expect(passes(scenario, calls, fixed ? "FAIL" : "PASS")).toBe(false)
    expect(passes(scenario, expected(!fixed), answer)).toBe(false)
    for (const row of calls)
      expect(
        passes(
          scenario,
          calls.filter((c) => c !== row),
          answer,
        ),
      ).toBe(false)
  })

  if (process.env.DIBIT_HISTORY_SMOKE === "1")
    test(
      "historical saves on " + scenario.id,
      async () => {
        const { tools, close } = await scenario.setup()
        try {
          const run = tools.check_saves.run
          expect((await run({ first: "A", timing: "other" })).error).toBeDefined()
          for (const { result } of expected(fixed)) {
            expect(await run({ first: result.first, timing: result.timing })).toEqual(result)
          }
        } finally {
          close()
        }
      },
      30000,
    )
}
