import type { CatalogCourse, CatalogCourses } from "./catalog"
import { selectedGroups } from "./catalog"
import { consideredCourses, isConsidered, sureCourses } from "./considering"
import type { DibItCourse } from "./models"
import { anyOverlap, compareExams, groupSlots, groupType, lessonFit, planSemester, type ExamPair } from "./planFit"

/** What stands between one scheduled course and the courses the student is sure about. */
export interface CourseClashes {
  /**
   * always: no choice of groups avoids it. change: only another group in the named sure courses does.
   * Without names, the course fits beside each sure course but not beside all of them.
   */
  hours: { kind: "always" | "change"; courses: string[] } | undefined
  /** First sittings on the day of a sure course's first sitting. */
  examPairs: ExamPair[]
  /** The course's own groups that overlap the chosen groups of sure courses. Empty when no choice of groups would help. */
  groups: Record<string, string[]>
  /** For a considered course: the other considered courses that cannot be taken with it. */
  considered: string[]
}

const sameDay = (pair: ExamPair) => pair.days === 0 && pair.impact === 3

/** The catalog as if the chosen groups were final. A lesson type without a choice stays open. */
const withChosenGroups = (course: DibItCourse, info: CatalogCourse): CatalogCourse => {
  const chosen = selectedGroups(course, info)
  const types = new Set(chosen.map(groupType))
  return { ...info, groups: new Map([...info.groups].filter(([, group]) => chosen.includes(group) || !types.has(groupType(group)))) }
}

/** Groups that overlap a sure course: every chosen one, and the others only while their lesson type has no free choice yet. */
const groupClashes = (semester: string, info: CatalogCourse | undefined, course: DibItCourse, sure: DibItCourse[], catalog: CatalogCourses) => {
  const busy = sure.filter(other => other.id !== course.id).map(other => ({ id: other.id,
    slots: selectedGroups(other, catalog[other.id]).flatMap(group => groupSlots(other.id, semester, group).slots) }))
  const groups = [...info?.groups.values() ?? []].map(group => ({
    id: group.group, type: groupType(group), chosen: !!course.groups?.includes(group.group),
    others: busy.filter(({ slots }) => anyOverlap(groupSlots(course.id, semester, group).slots, slots)).map(({ id }) => id),
  }))
  const settled = new Set(groups.filter(group => group.chosen && !group.others.length).map(({ type }) => type))
  return Object.fromEntries(groups.filter(group => group.others.length && (group.chosen || !settled.has(group.type)))
    .map(({ id, others }) => [id, others]))
}

/**
 * One rule decides every alert: a course is loud only when it clashes with a sure course.
 * Two sure courses are therefore both loud, and between a sure and a considered course only the considered one is.
 * ponytail: judges the shown semester only; an annual course is judged again when its other semester is shown.
 */
export const scheduleClashes = (semester: string, catalog: CatalogCourses, courses: DibItCourse[]): Record<string, CourseClashes> => {
  const sure = sureCourses(courses)
  const plan = planSemester(semester, catalog, sure)
  const chosen: CatalogCourses = Object.fromEntries(sure.flatMap(course => {
    const info = catalog[course.id]
    return info ? [[course.id, withChosenGroups(course, info)]] : []
  }))
  const single = consideredCourses(courses).map(course => ({ id: course.id, plan: planSemester(semester, catalog, [course]) }))
  return Object.fromEntries(courses.map((course): [string, CourseClashes] => {
    const { id } = course
    const info = catalog[id]
    const candidate = { id, annual: [] }
    const hoursWith = (kind: "always" | "change", other: typeof plan) => {
      const fit = info ? lessonFit(candidate, other) : undefined
      return fit?.status === "clash" ? { kind, courses: fit.blockers.map(blocker => blocker.courseId) } : undefined
    }
    const always = hoursWith("always", plan)
    return [id, {
      hours: always ?? hoursWith("change", planSemester(semester, { ...chosen, [id]: info }, sure)),
      examPairs: compareExams(candidate, plan).issues.filter(sameDay),
      groups: always ? {} : groupClashes(semester, info, course, sure, catalog),
      considered: !isConsidered(course) ? [] : single.filter(other => other.id !== id && info
        && (lessonFit(candidate, other.plan).status === "clash" || compareExams(candidate, other.plan).issues.some(sameDay)))
        .map(other => other.id),
    }]
  }))
}
