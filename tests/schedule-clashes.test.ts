import { describe, expect, test } from "bun:test"
import { applyAnnualChanges } from "../src/annualCourses"
import { importSemesterCourses } from "../src/catalog"
import { setConsidered, settledCourses } from "../src/considering"
import type { DibIt } from "../src/models"
import { scheduleClashes } from "../src/scheduleClashes"

const group = (id: string, type: string, day: string, time: string) =>
  ({ group: id, lecturer: "", lessons: [{ day, time, type, building: "", room: "" }] })
const exams = (first: string, second: string) => [{ moed: "א", date: first }, { moed: "ב", date: second }]
const catalog = importSemesterCourses("2027a", {
  core: { name: "ליבה", exams: exams("01/02/2027", "01/03/2027"),
    groups: [group("01", "שיעור", "א", "10:00-12:00"), group("02", "תרגיל", "ב", "10:00-11:00"), group("03", "תרגיל", "ג", "10:00-11:00")] },
  blocked: { name: "חסום", exams: exams("10/02/2027", "10/03/2027"), groups: [group("01", "שיעור", "א", "11:00-13:00")] },
  alsoBlocked: { name: "חסום גם", exams: exams("20/02/2027", "20/03/2027"), groups: [group("01", "שיעור", "א", "12:00-14:00")] },
  flexible: { name: "גמיש", exams: exams("12/02/2027", "12/03/2027"),
    groups: [group("01", "שיעור", "ב", "10:00-12:00"), group("02", "שיעור", "ד", "10:00-12:00")] },
  needsChange: { name: "דורש החלפה", exams: exams("14/02/2027", "14/03/2027"), groups: [group("01", "שיעור", "ב", "10:00-12:00")] },
  sameExam: { name: "מבחן", exams: exams("01/02/2027", "20/03/2027"), groups: [group("01", "שיעור", "ה", "10:00-12:00")] },
  secondExam: { name: "מועד שני", exams: exams("25/02/2027", "01/02/2027"), groups: [group("01", "שיעור", "ה", "14:00-16:00")] },
})
const core = { id: "core", groups: ["01", "02"] }
const clashes = (...courses: { id: string; groups?: string[]; considering?: boolean }[]) => scheduleClashes("2027a", catalog, courses)
const quiet = { hours: undefined, examPairs: [], groups: {}, considered: [] }

describe("schedule clashes", () => {
  test("two sure courses that never fit are both loud", () => {
    const result = clashes(core, { id: "blocked" })
    expect(result.core!.hours).toEqual({ kind: "always", courses: ["blocked"] })
    expect(result.blocked!.hours).toEqual({ kind: "always", courses: ["core"] })
  })
  test("between a sure and a considered course only the considered one is loud", () => {
    const result = clashes(core, { id: "blocked", considering: true })
    expect(result.core).toEqual(quiet)
    expect(result.blocked!.hours).toEqual({ kind: "always", courses: ["core"] })
  })
  test("two considered courses get only a quiet note", () => {
    const result = clashes({ id: "blocked", considering: true }, { id: "alsoBlocked", considering: true })
    expect(result.blocked).toEqual({ ...quiet, considered: ["alsoBlocked"] })
    expect(result.alsoBlocked).toEqual({ ...quiet, considered: ["blocked"] })
  })
  test("an avoidable clash points at the chosen group, and settles once a free one is chosen", () => {
    expect(clashes(core, { id: "flexible", groups: ["01"] }).flexible).toEqual({ ...quiet, groups: { "01": ["core"] } })
    expect(clashes(core, { id: "flexible" }).flexible).toEqual({ ...quiet, groups: { "01": ["core"] } })
    expect(clashes(core, { id: "flexible", groups: ["02"] }).flexible).toEqual(quiet)
  })
  test("a course that fits only after a sure course changes its group names that course", () => {
    expect(clashes(core, { id: "needsChange", considering: true }).needsChange!.hours).toEqual({ kind: "change", courses: ["core"] })
    expect(clashes({ ...core, groups: ["01", "03"] }, { id: "needsChange", considering: true }).needsChange).toEqual(quiet)
  })
  test("only first sittings on one day are an exam alert", () => {
    expect(clashes(core, { id: "sameExam", considering: true }).sameExam!.examPairs.map(pair => pair.exam.course.id)).toEqual(["core"])
    expect(clashes(core, { id: "secondExam" }).secondExam).toEqual(quiet)
  })
  test("a course missing from the catalog says nothing", () => {
    expect(clashes(core, { id: "missing", considering: true })).toEqual({ core: quiet, missing: quiet })
  })
})

describe("considering mark", () => {
  const custom = { source: { yearly: { name: "שנתי", groups: [group("01", "שנתי", "א", "10:00-12:00")] } } }
  const view = (courses: DibIt["courses"]): DibIt => ({ semester: "2027a", courses, customCourses: custom })
  test("changes both semesters of an annual course and leaves no trace when removed", () => {
    const start = view({ "2027a": [{ id: "yearly" }, { id: "core" }], "2027b": [{ id: "yearly" }] })
    const marked = setConsidered(start, "2027a", "yearly", true)
    expect(marked.courses).toEqual({ "2027a": [{ id: "yearly", considering: true }, { id: "core" }], "2027b": [{ id: "yearly", considering: true }] })
    expect(setConsidered(marked, "2027b", "yearly", false)).toEqual(start)
  })
  test("a course that an annual edit creates in the other semester keeps the mark", () => {
    const { courses } = applyAnnualChanges(view({ "2027a": [{ id: "yearly", groups: ["01"], considering: true }] }),
      [{ semester: "2027a", id: "yearly", groups: ["01"], changedGroups: ["01"] }], {})
    expect(courses["2027b"]).toEqual([{ id: "yearly", groups: ["01"], considering: true }])
  })
  test("exports use the sure courses, or everything while nothing is sure", () => {
    const considered = { id: "blocked", considering: true }
    expect(settledCourses([core, considered])).toEqual([core])
    expect(settledCourses([considered])).toEqual([considered])
  })
})
