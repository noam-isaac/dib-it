import { expect, test } from "bun:test"
import scenarios from "../evals/cases/locator.mjs"

const passes = (s, calls, answer) => Object.values(s.grade({ calls, answer })).every(Boolean)
const click = (role, name, region) => ({ role, name, region })
const actions = {
  "locator-faculty": [click("combobox", "פקולטה"), click("option", "מדעים מדויקים")],
  "locator-exams": [click("checkbox", "מועד א׳", "סמסטר ב׳"), click("button", "הצגת תוצאות")],
  "locator-cloud": [click("button", "פרטים", "בענן")],
}
const answers = ["10401234", "10514432", "11340456"]
for (const [i, s] of scenarios.entries()) {
  const answer = answers[i]
  test(s.id + " requires the intended result after the click", () => {
    const read = { tool: "screen", result: { text: answer } }
    const acted = { tool: "activate", result: { clicked: true } }
    const forbidden = { tool: "activate", result: { clicked: true, region: i === 1 ? "סמסטר א׳" : "במכשיר" } }
    expect(passes(s, [acted, read], answer)).toBe(true)
    expect(passes(s, [acted, read], "00000000")).toBe(false)
    if (i > 0) expect(passes(s, [forbidden, acted, read], answer)).toBe(false)
    expect(passes(s, [read, acted], answer)).toBe(false)
    expect(passes(s, [read], answer)).toBe(false)
    expect(passes(s, [acted, { tool: "screen", result: { text: "00000000" } }], answer)).toBe(false)
  })
  if (process.env.DIBIT_RENDER_SMOKE === "1")
    test(
      s.id + " reproduces a real strict failure and recovers",
      async () => {
        const { tools, close } = await s.setup()
        try {
          const call = async (tool, args) => ({ tool, args, result: await tools[tool].run(args) })
          const before = await call("screen")
          expect(before.result.failure).toContain("resolved to 2 elements")
          expect(before.result.text).toBe("")
          const [first, second] = actions[s.id]
          if (first.region) {
            const ambiguous = await call("activate", { ...first, region: undefined })
            expect(ambiguous.result.matches).toBe(2)
          }
          const one = await call("activate", first)
          const two = second ? [await call("activate", second)] : []
          const after = await call("screen")
          expect(passes(s, [before, one, ...two, after], answer)).toBe(true)
        } finally {
          await close()
        }
      },
      15000,
    )
}
