import { expect, test } from "bun:test"
import { addCourse, allCourses, changeCourse, isConsidered, joinCourses, moveCourse, removeCourse, setConsidered, splitCourses } from "../src/considering"
import type { DibIt, DibItCourse } from "../src/models"
import { activePlanView, normalizePlans, updateActivePlan } from "../src/plans"
import { checkPrerequisites, getPastAndPresentCourses } from "../src/utilities"

const fall = "2077a", spring = "2077b"
const maybe = (id: string, groups?: string[]): DibItCourse => ({ id, ...groups ? { groups } : {}, considering: true })
const start = (courses: DibIt["courses"]) => normalizePlans({ semester: fall, courses })
const saved = (workspace: ReturnType<typeof start>, semester = fall) => workspace.plans[0]!.courses![semester]!
const edit = (workspace: ReturnType<typeof start>, change: (view: DibIt) => DibIt) => updateActivePlan(workspace, change(activePlanView(workspace)))

test("a plan without undecided courses is exactly the saved one", () => {
  const workspace = start({ [fall]: [{ id: "a", groups: ["01"] }, { id: "b" }], [spring]: [] })
  const view = activePlanView(workspace)
  expect(view.courses).toBe(workspace.plans[0]!.courses!)
  expect("considered" in view).toBe(false)
  expect(edit(workspace, current => ({ ...current, theme: "google" })).plans).toEqual(workspace.plans)
})

test("courses the student is sure about never include an undecided one", () => {
  const view = activePlanView(start({ [fall]: [maybe("x"), { id: "a" }], [spring]: [maybe("y")] }))
  expect(view.courses).toEqual({ [fall]: [{ id: "a" }], [spring]: [] })
  expect(view.considered).toEqual({ [fall]: [maybe("x")], [spring]: [maybe("y")] })
  const [past, present] = getPastAndPresentCourses(view, spring)
  expect([[...past], [...present]]).toEqual([["a"], ["a"]])
  expect(checkPrerequisites({ kind: "all", courses: ["a", "x"] }, past, present)).toBe("x")
})

test("a decision keeps the saved place of every course, also after the same course is marked and decided", () => {
  const workspace = start({ [fall]: [{ id: "a" }, { id: "b" }, { id: "c" }] })
  const marked = edit(workspace, view => setConsidered(view, fall, "a", true))
  expect(saved(marked)).toEqual([maybe("a"), { id: "b" }, { id: "c" }])
  expect(saved(edit(marked, view => setConsidered(view, fall, "a", false)))).toEqual(saved(workspace))
  // Reordering the sure courses leaves the undecided one where it was saved.
  expect(saved(edit(marked, view => moveCourse(view, fall, "b", 1))).map(({ id }) => id)).toEqual(["a", "c", "b"])
})

test("a course is in one list only, whatever adds it", () => {
  const workspace = start({ [fall]: [maybe("x", ["01"])] })
  expect(edit(workspace, view => addCourse(view, fall, "x"))).toEqual(workspace)
  // A view that names the course in both lists is saved as sure, because that is the later explicit decision.
  expect(saved(edit(workspace, view => ({ ...view, courses: { [fall]: [{ id: "x" }] } })))).toEqual([{ id: "x" }])
})

test("a damaged copy that holds a course twice keeps both entries", () => {
  const mixed = start({ [fall]: [{ id: "a", groups: ["1"] }, maybe("a", ["2"]), { id: "b" }] })
  expect(saved(edit(mixed, view => ({ ...view, theme: "google" })))).toEqual([{ id: "a", groups: ["1"] }, { id: "b" }, maybe("a", ["2"])])
  const twice = start({ [fall]: [{ id: "a", groups: ["1"] }, { id: "a", groups: ["2"] }] })
  expect(saved(edit(twice, view => setConsidered(view, fall, "a", true)))).toEqual([maybe("a", ["1"]), maybe("a", ["2"])])
})

test("random edits never lose, duplicate or silently change a course", () => {
  const random = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  for (let seed = 1; seed <= 300; seed++) {
    const next = random(seed), pick = <T>(items: T[]) => items[Math.floor(next() * items.length)]!
    const ids = ["a", "b", "c", "d", "e"]
    let workspace = start({ [fall]: [], [spring]: [{ id: "s" }, maybe("t")] })
    const model = new Map<string, { mark: boolean; groups: string[] }>()
    for (let step = 0; step < 25; step++) {
      const id = pick(ids), known = model.get(id), mark = next() < 0.5
      const before = saved(workspace).map(course => course.id)
      const action = pick(["add", "mark", "move", "remove", "groups"])
      workspace = edit(workspace, view => action === "add" ? addCourse(view, fall, id, mark) : action === "mark" ? setConsidered(view, fall, id, mark)
        : action === "move" ? moveCourse(view, fall, id, mark ? 1 : -1) : action === "remove" ? removeCourse(view, fall, id)
        : changeCourse(view, fall, id, course => ({ ...course, groups: [String(step)] })))
      if (action === "add" && !known) model.set(id, { mark, groups: [] })
      if (action === "remove") model.delete(id)
      if (known && action === "mark") model.set(id, { ...known, mark })
      if (known && action === "groups") model.set(id, { ...known, groups: [String(step)] })
      const list = saved(workspace)
      expect(new Map(list.map(course => [course.id, { mark: isConsidered(course), groups: course.groups ?? [] }]))).toEqual(new Map([...model].sort(([a], [b]) => list.findIndex(c => c.id === a) - list.findIndex(c => c.id === b))))
      expect(list.length).toBe(model.size)
      if (action === "mark" || action === "groups") expect(list.map(course => course.id)).toEqual(before)
      expect(saved(workspace, spring)).toEqual([{ id: "s" }, maybe("t")])
      const view = splitCourses({ courses: workspace.plans[0]!.courses })
      expect(joinCourses(workspace.plans[0]!.courses, view)).toEqual(workspace.plans[0]!.courses)
      expect(allCourses(view, fall).length).toBe(list.length)
    }
  }
})
