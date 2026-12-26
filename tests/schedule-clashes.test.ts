import { describe, expect, test } from "bun:test"
import { applyAnnualChanges } from "../src/annualCourses"
import { importSemesterCourses } from "../src/catalog"
import { allCourses, moveCourse, setConsidered } from "../src/considering"
import type { DibIt } from "../src/models"
import { type CourseClashes, hasClash, scheduleClashes, singleClash } from "../src/scheduleClashes"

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
  sunday: { name: "יום ראשון", groups: [group("01", "שיעור", "א", "16:00-18:00")] },
  twoDays: { name: "יומיים", groups: [group("01", "שיעור", "א", "17:00-19:00"), group("02", "תרגיל", "ב", "10:00-11:00")] },
  tuesday: { name: "יום שלישי", groups: [group("01", "שיעור", "ג", "10:00-11:00"), group("02", "שיעור", "ד", "18:00-19:00")] },
  onlyTuesday: { name: "רק יום שלישי", groups: [group("01", "שיעור", "ג", "10:00-11:00")] },
  tutorials: { name: "שני תרגילים", groups: [group("02", "תרגיל", "ב", "09:00-11:00"), group("03", "תרגיל", "ג", "10:00-11:00")] },
  keepsClash: { name: "חופף תמיד", groups: [{ group: "01", lecturer: "", lessons: [
    { day: "ב", time: "09:00-10:00", type: "שיעור", building: "", room: "" }, { day: "ג", time: "09:00-10:30", type: "שיעור", building: "", room: "" }] }] },
  between1: { name: "צד א", groups: [group("01", "שיעור", "ו", "08:00-10:00")] },
  between2: { name: "צד ב", groups: [group("01", "שיעור", "ו", "10:00-12:00")] },
  between: { name: "באמצע", groups: [group("01", "שיעור", "ו", "09:00-10:00"), group("02", "שיעור", "ו", "10:00-11:00")] },
  sameExam: { name: "מבחן", exams: exams("01/02/2027", "20/03/2027"), groups: [group("01", "שיעור", "ה", "10:00-12:00")] },
  bothSecond: { name: "מועדי ב", exams: exams("25/02/2027", "01/03/2027"), groups: [group("01", "שיעור", "ו", "10:00-12:00")] },
  secondExam: { name: "מועד שני", exams: exams("25/02/2027", "01/02/2027"), groups: [group("01", "שיעור", "ה", "14:00-16:00")] },
})
const core = { id: "core", groups: ["01", "02"] }
const clashes = (...courses: { id: string; groups?: string[]; considering?: boolean }[]) => scheduleClashes({ semester: "2027a", catalog, courses })
const quiet = { hours: [], examPairs: [], considered: [] }
/** Each hour clash as its kind and the courses that it names. */
const hours = (result: CourseClashes | undefined) => result!.hours.map(({ kind, blockers }) => [kind, ...blockers.map(({ courseId }) => courseId)])

describe("schedule clashes", () => {
  test("two sure courses that never fit are both loud", () => {
    const result = clashes(core, { id: "blocked" })
    expect(hours(result.core)).toEqual([["always", "blocked"]])
    expect(hours(result.blocked)).toEqual([["always", "core"]])
  })
  test("between a sure and a considered course only the considered one is loud", () => {
    const result = clashes(core, { id: "blocked", considering: true })
    expect(result.core).toEqual(quiet)
    expect(hours(result.blocked)).toEqual([["always", "core"]])
  })
  test("two considered courses get only a quiet note", () => {
    const result = clashes({ id: "blocked", considering: true }, { id: "alsoBlocked", considering: true })
    expect(result.blocked).toEqual({ ...quiet, considered: ["alsoBlocked"] })
    expect(result.alsoBlocked).toEqual({ ...quiet, considered: ["blocked"] })
  })
  test("a clash that another group of the same course avoids is not reported", () => {
    expect(clashes(core, { id: "flexible", groups: ["01"] })).toEqual({ core: quiet, flexible: quiet })
  })
  test("a course that fits only after a sure course changes its group names that course", () => {
    expect(hours(clashes(core, { id: "needsChange", considering: true }).needsChange)).toEqual([["change", "core"]])
    expect(clashes({ ...core, groups: ["01", "03"] }, { id: "needsChange", considering: true }).needsChange).toEqual(quiet)
  })
  test("a group change that pushes the sure course onto another one is not offered as the whole solution", () => {
    const considered = { id: "needsChange", considering: true }
    // Group 03 of core meets with the chosen group of the other course, which can move as well.
    const movable = clashes(core, { id: "tuesday", groups: ["01"] }, considered).needsChange
    expect(movable!.hours.map(({ kind, blockers, more }) => [kind, blockers.map(({ courseId }) => courseId), !!more])).toEqual([["change", ["core"], true]])
    // Here the other course has nowhere to go.
    expect(hours(clashes(core, { id: "onlyTuesday", groups: ["01"] }, considered).needsChange)).toEqual([["always"]])
  })
  test("sure courses that already clash do not hide what the others rule out", () => {
    const accepted = [{ id: "blocked", groups: ["01"] }, { id: "alsoBlocked", groups: ["01"] }]
    const considered = { id: "needsChange", considering: true }
    const stuck = clashes({ id: "tutorials", groups: ["02"] }, { id: "onlyTuesday", groups: ["01"] }, ...accepted, considered)
    expect(hours(stuck.needsChange)).toEqual([["always"]])
    const free = clashes({ id: "tutorials", groups: ["02"] }, ...accepted, considered)
    expect(hours(free.needsChange)).toEqual([["change", "tutorials"]])
    expect(hours(clashes({ id: "between1" }, { id: "between2" }, ...accepted, { id: "between", considering: true }).between)).toEqual([["always"]])
  })
  test("a group change is not offered when only a course that never fits leaves it possible", () => {
    const result = clashes({ id: "sunday" }, core, { id: "onlyTuesday", groups: ["01"] }, { id: "twoDays", considering: true }).twoDays
    expect(hours(result)).toEqual([["always", "sunday"], ["always"]])
  })
  test("a sure course may keep a clash it already had when it changes its group", () => {
    // tutorials meets keepsClash in both of its groups, so moving it for needsChange adds nothing new.
    const result = clashes({ id: "tutorials", groups: ["02"] }, { id: "keepsClash", groups: ["01"] }, { id: "needsChange", considering: true })
    expect(hours(result.needsChange)).toEqual([["change", "tutorials"]])
  })
  test("one day with a first sitting is an exam clash, whichever course it belongs to", () => {
    const pairs = (result: ReturnType<typeof clashes>, id: string) => result[id]!.examPairs.map(({ own, exam }) => [own.moed, exam.moed, exam.course.id])
    expect(pairs(clashes(core, { id: "sameExam", considering: true }), "sameExam")).toEqual([["א", "א", "core"]])
    const sure = clashes(core, { id: "secondExam" })
    expect(pairs(sure, "secondExam")).toEqual([["ב", "א", "core"]])
    expect(pairs(sure, "core")).toEqual([["א", "ב", "secondExam"]])
    const considered = clashes(core, { id: "secondExam", considering: true })
    expect(considered.core).toEqual(quiet)
    expect(hasClash(considered.secondExam)).toBe(true)
  })
  test("two second sittings on one day are not reported", () => {
    expect(clashes(core, { id: "bothSecond" })).toEqual({ core: quiet, bothSecond: quiet })
  })
  test("two considered courses with exams on one day get only the quiet line", () => {
    const result = clashes({ id: "sameExam", considering: true }, { id: "secondExam", considering: true })
    expect(result).toEqual({ sameExam: { ...quiet, considered: ["secondExam"] }, secondExam: { ...quiet, considered: ["sameExam"] } })
  })
  test("names the course in the way only when it is the only one", () => {
    const single = (...courses: Parameters<typeof clashes>) => singleClash(clashes(...courses).blocked!)
    expect(single(core, { id: "blocked" })).toEqual({ id: "core", semesters: ["2027a"] })
    expect(single(core, { id: "alsoBlocked" }, { id: "blocked" })).toBeUndefined()
    // Blocked by the two together, although it fits beside each of them.
    const crowded = clashes({ id: "between1" }, { id: "between2" }, { id: "between" }).between!
    expect(hours(crowded)).toEqual([["always"]])
    expect(hasClash(crowded)).toBe(true)
    expect(singleClash(crowded)).toBeUndefined()
  })
  test("a red clash with one course does not hide a yellow one with another", () => {
    const result = clashes(core, { id: "sunday" }, { id: "twoDays" }).twoDays!
    expect(hours(result)).toEqual([["always", "sunday"], ["change", "core"]])
    expect(singleClash(result)).toBeUndefined()
  })
  test("a course missing from the catalog says nothing", () => {
    expect(clashes(core, { id: "missing", considering: true })).toEqual({ core: quiet, missing: quiet })
  })
})

describe("clashes in the other semester of the year", () => {
  const spring = importSemesterCourses("2027b", {
    yearly: { name: "שנתי", exams: exams("01/07/2027", "01/08/2027"), groups: [group("01", "שיעור", "א", "10:00-12:00"), group("02", "שיעור", "ב", "10:00-12:00")] },
    rival: { name: "שנתי נוסף", exams: exams("01/07/2027", "20/08/2027"), groups: [group("01", "שיעור", "ד", "10:00-12:00")] },
    sunday: { name: "יום ראשון", groups: [group("01", "שיעור", "א", "11:00-13:00")] },
    monday: { name: "יום שני", groups: [group("01", "שיעור", "ב", "11:00-13:00")] },
  })
  const fall = importSemesterCourses("2027a", {
    yearly: { name: "שנתי", groups: [group("01", "שיעור", "ה", "10:00-12:00"), group("02", "שיעור", "ו", "10:00-12:00")] },
    rival: { name: "שנתי נוסף", groups: [group("01", "שיעור", "ד", "10:00-12:00")] },
    friday: { name: "יום שישי", groups: [group("01", "שיעור", "ו", "10:00-12:00")] },
  })
  type Courses = { id: string; groups?: string[]; considering?: boolean }[]
  const annual = (id: string) => ({ yearly: ["01", "02"], rival: ["01"] })[id] ?? []
  const both = (first: Courses, second: Courses) =>
    scheduleClashes({ semester: "2027a", catalog: fall, courses: first }, { semester: "2027b", catalog: spring, courses: second }, annual)
  const yearly = { id: "yearly", groups: ["01"] }

  test("an annual course is red when the other semester leaves it no group", () => {
    const { yearly: result } = both([yearly], [yearly, { id: "sunday" }, { id: "monday" }])
    // Each of the two still leaves one group, so none of them alone is in the way.
    expect(hours(result)).toEqual([["always"]])
    expect(both([yearly], [yearly, { id: "sunday" }, { id: "monday", considering: true }]).yearly).toEqual(quiet)
  })
  test("one group has to fit in both semesters", () => {
    expect(hours(both([yearly, { id: "friday" }], [yearly, { id: "sunday" }]).yearly)).toEqual([["always"]])
    expect(both([yearly, { id: "friday" }], [yearly]).yearly).toEqual(quiet)
  })
  test("the chosen group of an annual course is final in both semesters", () => {
    const considered = { id: "friday", considering: true }
    expect(both([yearly, considered], [yearly]).friday).toEqual(quiet)
    expect(hours(both([{ ...yearly, groups: ["02"] }, considered], [{ ...yearly, groups: ["02"] }]).friday)).toEqual([["change", "yearly"]])
  })
  test("the exams of the other semester count for annual courses", () => {
    const rival = { id: "rival", considering: true }
    const result = both([yearly, rival], [yearly, rival])
    expect(result.rival!.examPairs.map(({ exam }) => exam.course.id)).toEqual(["yearly"])
    expect(result.yearly).toEqual(quiet)
  })
  test("a course saved in both semesters is in the way only where it clashes", () => {
    const twice = { id: "twice" }
    const single = (time: string, exam: string) => {
      const course = (day: string, hours: string, date: string) => ({ twice: { name: "פעמיים", exams: exams(date, "30/08/2027"), groups: [group("01", "שיעור", day, hours)] } })
      const add = (semester: string, source: Parameters<typeof importSemesterCourses>[1], catalog: typeof fall) => ({ ...catalog, ...importSemesterCourses(semester, source) })
      return singleClash(scheduleClashes(
        { semester: "2027a", catalog: add("2027a", course("ד", time, "01/02/2027"), fall), courses: [twice, { id: "rival" }] },
        { semester: "2027b", catalog: add("2027b", course("ג", "10:00-12:00", exam), spring), courses: [twice, { id: "rival" }] }, annual).rival!)
    }
    expect(single("16:00-18:00", "01/07/2027")).toEqual({ id: "twice", semesters: ["2027b"] })
    expect(single("11:00-13:00", "15/07/2027")).toEqual({ id: "twice", semesters: ["2027a"] })
    expect(single("11:00-13:00", "01/07/2027")).toEqual({ id: "twice", semesters: ["2027a", "2027b"] })
  })
})

describe("considering mark", () => {
  const custom = { source: { yearly: { name: "שנתי", groups: [group("01", "שנתי", "א", "10:00-12:00")] } } }
  const view = (courses: DibIt["courses"]): DibIt => ({ semester: "2027a", courses, customCourses: custom })
  test("moves an annual course between the lists in both semesters and leaves no trace when it moves back", () => {
    const start = view({ "2027a": [{ id: "core" }, { id: "yearly" }], "2027b": [{ id: "yearly" }] })
    const marked = setConsidered(start, "2027a", "yearly", true)
    expect(marked.courses).toEqual({ "2027a": [{ id: "core" }], "2027b": [] })
    expect(marked.considered).toEqual({ "2027a": [{ id: "yearly", considering: true }], "2027b": [{ id: "yearly", considering: true }] })
    expect(setConsidered(marked, "2027b", "yearly", false)).toEqual(start)
  })
  test("a course that an annual edit creates in the other semester keeps the mark", () => {
    const { courses } = applyAnnualChanges(view({ "2027a": [{ id: "yearly", groups: ["01"], considering: true }] }),
      [{ semester: "2027a", id: "yearly", groups: ["01"], changedGroups: ["01"] }], {})
    expect(courses["2027b"]).toEqual([{ id: "yearly", groups: ["01"], considering: true }])
  })
  test("arrows move a course inside its own list and stop at its ends", () => {
    const start = view({ "2027a": [{ id: "a" }, { id: "b" }] })
    const both = { ...start, considered: { "2027a": [{ id: "x", considering: true }, { id: "y", considering: true }] } }
    const ids = (id: string, step: 1 | -1) => allCourses(moveCourse(both, "2027a", id, step), "2027a").map(course => course.id).join("")
    expect([ids("a", 1), ids("b", -1), ids("x", 1), ids("y", -1)]).toEqual(["baxy", "baxy", "abyx", "abyx"])
    expect([ids("b", 1), ids("x", -1), ids("missing", 1)]).toEqual(["abxy", "abxy", "abxy"])
  })
})
