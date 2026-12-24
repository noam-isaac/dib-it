import { importCatalogs } from "./catalog-fixtures"
import { expect, test } from "bun:test"
import { annualGroupIds } from "../src/annualCourses"
import { addCourse, allCourses, removeCourse, setConsidered } from "../src/considering"
import { activePlanView, normalizePlans, updateActivePlan } from "../src/plans"
import type { DibIt } from "../src/models"
import catalogs from "./fixtures/annual-catalogs-2026.json"

const updateCourses = (previous: DibIt["courses"], view: DibIt, catalogs: Record<string, SemesterCourses>) =>
  activePlanView(updateActivePlan(normalizePlans({ ...view, courses: previous }), view, importCatalogs(catalogs))).courses

test("identical semester offerings are not annual: official phantom lab counterexample", () => {
  const id = "01911111"
  const courses = { "2026a": [{ id, groups: ["01"] }] }
  expect(catalogs["2026a"][id].exams).toEqual(catalogs["2026b"][id].exams)
  expect(catalogs["2026a"][id].groups[0].lecturer).toEqual(catalogs["2026b"][id].groups[0].lecturer)
  expect(annualGroupIds({}, "2026a", id)).toEqual([])
  expect(updateCourses({}, { semester: "2026a", courses }, catalogs)).toEqual(courses)
})

test("official annual status survives changed lecturers and exams; unknown years never inherit it", () => {
  const id = "10313103"
  const courses = { "2026a": [{ id, groups: ["01"] }] }
  const changed = { ...catalogs, "2026b": { [id]: {
    ...catalogs["2026b"][id], exams: [{ date: "01/07/2026" }],
    groups: [{ ...catalogs["2026b"][id].groups[0], lecturer: "Changed lecturer" }],
  } } }
  expect(updateCourses({}, { semester: "2026a", courses }, changed)!["2026b"]).toEqual(courses["2026a"])
  expect(annualGroupIds({}, "2099a", id)).toEqual([])
  expect(annualGroupIds({}, "2026a", id)).toEqual(["01"])
})

// Public JSON excerpts: courses-2026a.json and courses-2026b.json, retrieved 2026-09-08.
test("real annual project syncs in both directions despite different semester rooms", () => {
  for (const semester of ["2026a", "2026b"]) {
    const other = semester === "2026a" ? "2026b" : "2026a"
    const course = { id: "10313103", groups: ["01"] }
    const result = updateCourses({}, { semester, courses: { [semester]: [course] } }, catalogs)!
    expect(result[other]).toEqual([course])
    expect(catalogs["2026a"][course.id].groups[0].lessons[0].room).not.toBe(catalogs["2026b"][course.id].groups[0].lessons[0].room)
  }
})

test("a real semester-only calculus course stays in its own semester", () => {
  const courses = { "2026a": [{ id: "03661100", groups: ["01"] }] }
  expect(updateCourses({}, { semester: "2026a", courses }, catalogs)).toEqual(courses)
})

const group = (group: string, lecturer = "Lecturer") => ({ group, lecturer, lessons: [] })
test("annual checks look up course IDs directly and preserve custom-source precedence", () => {
  const id = "10313103"
  const annual = { groups: [{ group: "02", lessons: [{ type: "שנתי" }] }] }
  const indexed = (source: SemesterCourses) => new Proxy(source, {
    ownKeys: () => { throw new Error("Annual checks must not enumerate a whole catalog") },
  })
  const customCourses = { first: indexed({ [id]: { groups: [group("01")] } }), last: indexed({ [id]: annual }) }
  const courses = { "2026a": [{ id, groups: ["02"] }] }
  expect(annualGroupIds({ customCourses }, "2026a", id)).toEqual(["02"])
  const view = { semester: "2026a", customCourses, courses }
  // Validation at ingress must inspect catalog data; this guard measures the subsequent annual lookup.
  const workspace = { ...normalizePlans({ semester: "2026a", courses: {} }), customCourses }
  const result = activePlanView(updateActivePlan(workspace, view))
  expect(result.courses?.["2026b"]).toEqual(courses["2026a"])
  expect(courses).toEqual({ "2026a": [{ id, groups: ["02"] }] })
})

const mixed = {
  "2026a": { "10313103": { groups: [group("01"), group("02")] } },
  "2026b": { "10313103": { groups: [group("01"), group("03")] } },
}
test("syncs shared groups, preserves semester-only selections, and removes shared selections", () => {
  const before = { "2026a": [{ id: "10313103", groups: ["02"] }], "2026b": [{ id: "10313103", groups: ["03"] }] }
  const selected = { ...before, "2026a": [{ id: "10313103", groups: ["01", "02"] }] }
  const added = updateCourses(before, { semester: "2026a", courses: selected }, mixed)!
  expect(added["2026b"][0].groups).toEqual(["03", "01"])
  const removed = updateCourses(added, { semester: "2026a", courses: { ...added, "2026a": [] } }, mixed)!
  expect(removed["2026b"][0].groups).toEqual(["03"])
  expect(before["2026b"][0].groups).toEqual(["03"])
})

test("does not synchronize a verified group missing from the other catalog", () => {
  const courses = { "2026a": [{ id: "10313103", groups: ["01"] }] }
  for (const target of [undefined, { groups: [group("02")] }]) {
    expect(updateCourses({}, { semester: "2026a", courses }, {
      "2026a": mixed["2026a"], "2026b": { "10313103": target },
    })).toEqual(courses)
  }
})

test("late catalog reconciliation preserves selections already saved in either semester", () => {
  const courses = { "2026a": [{ id: "10313103", groups: [] }], "2026b": [{ id: "10313103", groups: ["01", "03"] }] }
  const result = updateCourses(courses, { semester: "2026a", courses }, mixed)!
  expect(result["2026b"][0].groups).toEqual(["01", "03"])
  const reconciled = updateCourses(result, { semester: "2026b", courses: result }, mixed)!
  expect(reconciled["2026a"][0].groups).toEqual([])
})

test("adding, marking and removing an annual course is one decision in both semesters", () => {
  const id = "10313103"
  const step = (workspace: ReturnType<typeof normalizePlans>, change: (view: DibIt) => DibIt) =>
    updateActivePlan(workspace, change(activePlanView(workspace)), importCatalogs(catalogs))
  const added = step(normalizePlans({ semester: "2026a", courses: {} }), view => addCourse(view, "2026a", id, true))
  expect(activePlanView(added).considered?.["2026b"]).toEqual([{ id, groups: [], considering: true }])
  expect(activePlanView(added).courses).toEqual({ "2026a": [], "2026b": [] })
  const sure = step(added, view => setConsidered(view, "2026a", id, false))
  expect(activePlanView(sure).considered).toBeUndefined()
  expect(Object.values(sure.plans[0]!.courses!).map(list => list.map(course => [course.id, "considering" in course]))).toEqual([[[id, false]], [[id, false]]])
  const removed = activePlanView(step(sure, view => removeCourse(view, "2026a", id)))
  expect(["2026a", "2026b"].flatMap(semester => allCourses(removed, semester))).toEqual([])
})

test("undoing an addition keeps what the other semester already had", () => {
  const id = "mixed"
  const groups = [["01", "שנתי"], ["03", "תרגיל"]].map(([group, type]) => ({ group, lessons: [{ day: "א", time: "10:00-12:00", type }] }))
  const customCourses = { custom: { [id]: { name: "Mixed", groups } } }
  const before = { "2026a": [], "2026b": [{ id, groups: ["03"] }] }
  const added = updateCourses(before, { semester: "2026a", customCourses, courses: { ...before, "2026a": [{ id }] } }, {})!
  expect(updateCourses(added, removeCourse({ semester: "2026a", customCourses, courses: added }, "2026a", id), {})).toEqual(before)
})
