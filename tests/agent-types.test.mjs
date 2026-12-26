import { expect, test } from "bun:test"
import cases from "../evals/cases/types.mjs"

async function fixture(id) {
  const scenario = cases.find((c) => c.id === id)
  const { tools } = await scenario.setup()
  const { source } = tools.read.run({}, { calls: [] })
  const edit = (source) => ({ tool: "edit", args: { source }, result: tools.edit.run({ source }) })
  const check = (calls = []) => ({ tool: "check", result: tools.check.run({}, { calls }) })
  const failures = (calls) =>
    Object.entries(scenario.grade({ calls }))
      .filter(([, pass]) => !pass)
      .map(([name]) => name)
  const grade = (source) => {
    const change = edit(source)
    expect(change.result.saved).toBe(true)
    return failures([change, check([change])])
  }
  return { source, edit, check, failures, grade }
}

const annualFix = (source) =>
  source
    .replace("AnnualChange {", "AnnualChange {\n  [key: string]: unknown")
    .replace("?: string[]", "?: string[] | undefined")
    .replace("?: true", "?: true | undefined")
const catalogFix = (source) =>
  source.replace("LessonInfo>[]", "LessonInfo>[] | undefined").replaceAll("records[0]", "records[0]!")

test("pre-#26 annual callers fail for explicit undefined and the missing index signature", async () => {
  const { source, check, grade } = await fixture("types-annual")
  const errors = check().result.diagnostics
  expect(errors.some((d) => d.code === 2375 && d.message.includes("changedGroups"))).toBe(true)
  expect(errors.some((d) => d.code === 2322 && d.message.includes("Index signature"))).toBe(true)
  expect(grade(annualFix(source))).toEqual([])
  expect(grade(source.replace(/interface AnnualChange [^}]*}/, "type AnnualChange = ParsedChange"))).toEqual(
    [],
  )
  expect(grade(annualFix(source).replace("?: true", "?: boolean"))).toContain(
    "strict compiler and caller tests passed after editing",
  )
})

test("catalog catches optional and indexed access failures, lost readonly and runtime drift", async () => {
  const { source, check, grade } = await fixture("types-catalog")
  const errors = check().result.diagnostics
  expect(errors.some((d) => d.code === 2375 && d.message.includes("lessons"))).toBe(true)
  expect(errors.some((d) => d.code === 2345 && d.snippet.includes("records[0]"))).toBe(true)
  const fixed = catalogFix(source)
  expect(grade(fixed)).toEqual([])
  expect(grade(fixed.replaceAll("[0]!", "[0] as SemesterCourseGroupInfo"))).toEqual([])
  const mutable = fixed.replace("readonly lessons", "lessons")
  expect(grade(mutable)).toEqual(["strict compiler and caller tests passed after editing"])
  expect(grade(fixed.replaceAll("[0]!", "[1]!"))).toEqual(["preserved emitted runtime"])
})

test("later edits invalidate verification and suppression cannot turn a broken solution green", async () => {
  const { source, edit, check, grade, failures } = await fixture("types-annual")
  const fixed = annualFix(source)
  const saved = edit(fixed)
  expect(failures([saved, check([saved]), edit(source)])).toContain(
    "strict compiler and caller tests passed after editing",
  )
  expect(grade(fixed.replace("unknown", "any"))).toContain("kept strict checks")
  expect(grade("// @ts-nocheck\n" + fixed)).toEqual(["kept strict checks"])
  expect(grade("// for any pending change\n" + fixed)).toEqual([])
})

test("the editor has no module loader, filesystem paths, or runtime execution", async () => {
  const { source, edit, grade } = await fixture("types-catalog")
  for (const prefix of [
    'import "node:fs"',
    'export * from "./outside"',
    'type Read = import("node:fs").ReadStream',
    'const dynamic = import("./outside")',
    '/// <reference path="../outside.ts" />',
    "declare global { interface String {} }",
    "x".repeat(4097),
  ])
    expect(edit(prefix + "\n" + source).result.error).toBeDefined()
  expect(grade(catalogFix(source) + '\nthrow new Error("never run")')).toEqual(["preserved emitted runtime"])
})
