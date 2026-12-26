import { expect, test } from "bun:test"
import cases from "../evals/cases/render.mjs"

const [desktop, dark, mobile] = cases
const settings = { base: "original", gap: "badge", ink: "adaptive", lines: "wrap" }
const edit = (changes) => ({ tool: "edit_card", result: desktop.tools.edit_card.run(changes, { calls: [] }) })
const shot = (result) => ({ tool: "capture", result })
const before = {
  id: "shot-1",
  version: "original",
  theme: "light",
  layout: "row",
  width: 1280,
  accent: "teal",
  fields: { code: "03681234", credits: "4" },
}
const after = {
  ...before,
  id: "shot-3",
  version: "draft",
  revision: 1,
  badge: true,
  clipped: false,
  contrast: 7,
}
const grade = (a, b, scenario = desktop) =>
  scenario.grade({ calls: [shot(a), edit(settings), shot(b)], answer: "shot-1 shot-3" })
const passes = (checks) => Object.values(checks).every(Boolean)

test("a cited, matching pair is required and later edits invalidate the draft", () => {
  expect(passes(grade(before, after))).toBe(true)
  const calls = [shot(before), edit(settings), shot(after)]
  expect(passes(desktop.grade({ calls, answer: "shot-1 shot-30" }))).toBe(false)
  expect(passes(desktop.grade({ calls: [...calls, edit(settings)], answer: "shot-1 shot-3" }))).toBe(false)
  expect(passes(grade(before, { ...after, width: 1220 }))).toBe(false)
  expect(
    passes(grade({ ...before, layout: "stacked", width: 640 }, { ...after, layout: "stacked", width: 640 })),
  ).toBe(false)
})

test("removing metadata, clipping the gap and changing course colors fail independently", () => {
  for (const change of [
    { fields: { code: "03681234" } },
    { accent: "gray" },
    { badge: false },
    { clipped: true },
    { contrast: 1.2 },
  ]) {
    expect(passes(grade(before, { ...after, ...change }))).toBe(false)
  }
  expect(passes(grade(before, after, dark))).toBe(false)
  expect(passes(grade(before, after, mobile))).toBe(false)
})

test("the editor accepts only predefined styling choices and viewport bounds", async () => {
  expect(edit({ base: "draft", gap: "custom" }).result.error).toBeDefined()
  expect(edit({ base: "draft", markup: "anything" }).result.error).toBeDefined()
  expect(
    (await desktop.tools.capture.run({ version: "draft", width: "8192" }, { calls: [] })).error,
  ).toBeDefined()
})

// Normal unit tests run before CI installs Chromium. Opt in to check real rendering locally.
if (process.env.DIBIT_RENDER_SMOKE === "1") {
  for (const scenario of cases) {
    test(
      scenario.id + " Chromium screenshots and measured layout",
      async () => {
        const options = {
          width: scenario === mobile ? "390" : "1280",
          theme: scenario === dark ? "dark" : "light",
        }
        const capture = async (version, calls = []) => {
          const { image, ...facts } = await scenario.tools.capture.run({ version, ...options }, { calls })
          const png = Buffer.from(image, "base64")
          expect(png.readUInt32BE(16)).toBe(Number(options.width))
          expect(facts.fields.code).toBe("03681234")
          return facts
        }
        const a = await capture("original")
        const changed = (changes) => capture("draft", [shot(a), edit(changes)])
        const b = await changed(settings)
        expect(passes(grade(a, b, scenario))).toBe(true)
        if (scenario === dark) {
          const faded = await changed({ base: "original", gap: "badge" })
          expect(faded.contrast).toBeLessThan(4.5)
          expect(passes(grade(a, faded, scenario))).toBe(false)
        } else if (scenario === mobile) {
          expect(a.clipped).toBe(true)
          expect(b.clipped).toBe(false)
        } else {
          const compact = await scenario.tools.capture.run({ version: "draft" }, { calls: [] })
          expect(compact.fields.code).toBeUndefined()
          expect(compact.layout).toBe("stacked")
        }
      },
      30000,
    )
  }
}

test("extra evidence is fine but a single cited pair must satisfy every requirement", () => {
  const extra = shot({ ...after, id: "shot-4", width: 390, layout: "stacked" })
  const score = (main) =>
    passes(
      desktop.grade({
        calls: [shot(before), edit(settings), extra, shot(main)],
        answer: "shot-1 shot-4 shot-3",
      }),
    )
  expect(score(after)).toBe(true)
  expect(score({ ...after, contrast: 1 })).toBe(false)
  expect(score({ ...after, fields: {} })).toBe(false)
})
