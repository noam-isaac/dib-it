import type { CatalogCourses } from "./catalog"
import { selectedGroups } from "./catalog"
import { consideredCourses, isConsidered, sureCourses } from "./considering"
import type { DibItCourse } from "./models"
import { compareExams, groupType, jointSchedule, lessonFit, planSemester, type Blocker, type ExamPair } from "./planFit"

/** One semester of the schedule. */
export interface ScheduleSemester {
  semester: string
  catalog: CatalogCourses
  courses: DibItCourse[]
}

/** What stands between one scheduled course and the courses the student is sure about. */
export interface CourseClashes {
  /**
   * always: no choice of groups avoids these courses. change: only another group in these sure courses does.
   * Without blockers, the course fits beside each sure course but not beside all of them.
   */
  hours: { kind: "always" | "change"; blockers: Blocker[] }[]
  /** Sittings on the day of a sure course's exam, where at least one of the two is a first sitting. */
  examPairs: ExamPair[]
  /** For a considered course: the other considered courses that cannot be taken with it. */
  considered: string[]
}

const sameDay = (pair: ExamPair) => pair.days === 0 && pair.impact >= 2

/** These courses as if their chosen groups were final. A lesson type without a choice stays open. */
const withChosenGroups = (courses: DibItCourse[], catalog: CatalogCourses): CatalogCourses =>
  Object.fromEntries(courses.map(course => {
    const info = catalog[course.id]
    const chosen = selectedGroups(course, info)
    const types = new Set(chosen.map(groupType))
    return [course.id, info && { ...info,
      groups: new Map([...info.groups].filter(([, group]) => chosen.includes(group) || !types.has(groupType(group)))) }]
  }))

export const hasClash = (clashes: CourseClashes | undefined): clashes is CourseClashes =>
  !!clashes && clashes.hours.length + clashes.examPairs.length > 0

/** The sure course in the way, when there is exactly one, and the semesters where it is. It may be saved in the other one too. */
export const singleClash = ({ hours, examPairs }: CourseClashes) => {
  const found = [
    ...hours.flatMap(({ blockers }) => blockers.map(({ courseId, semester }) => ({ id: courseId, semester }))),
    ...examPairs.map(({ exam, semester }) => ({ id: exam.course.id, semester })),
  ]
  const id = found[0]?.id
  // Hours without blockers are blocked by several courses together.
  return id && found.every(clash => clash.id === id) && hours.every(({ blockers }) => blockers.length)
    ? { id, semesters: [...new Set(found.map(({ semester }) => semester))] } : undefined
}

/**
 * One rule decides every alert: a course is loud only when it clashes with a sure course.
 * Two sure courses are therefore both loud, and between a sure and a considered course only the considered one is.
 * The other semester of the year counts for annual courses, which have to fit in both.
 */
export const scheduleClashes = (shown: ScheduleSemester, other?: ScheduleSemester,
  annualGroups: (id: string) => readonly string[] = () => []): Record<string, CourseClashes> => {
  const compareWith = (pick: (courses: DibItCourse[]) => DibItCourse[], chosen = false) => {
    const plan = ({ semester, catalog, courses }: ScheduleSemester) => planSemester(semester,
      chosen ? withChosenGroups(pick(courses), catalog) : catalog, pick(courses), annualGroups)
    const current = plan(shown), next = other && plan(other)
    const joint = next && jointSchedule(current, next)
    // The compared course can still change its own group, so it is read from the full catalog.
    const here = { ...current, catalog: shown.catalog }, there = next && { ...next, catalog: other.catalog }
    return (id: string) => {
      const candidate = { id, annual: there ? annualGroups(id) : [] }
      const fit = shown.catalog[id] && lessonFit(candidate, here, there, joint)
      return {
        blockers: fit?.status === "clash" ? fit.blockers : undefined,
        examPairs: compareExams(candidate, here, there).issues.filter(sameDay),
      }
    }
  }
  const anyGroups = compareWith(sureCourses), chosenGroups = compareWith(sureCourses, true)
  const single = consideredCourses(shown.courses).map(({ id }) =>
    ({ id, compare: compareWith(courses => courses.filter(course => course.id === id)) }))
  return Object.fromEntries(shown.courses.map((course): [string, CourseClashes] => {
    const { id } = course
    const { blockers: always, examPairs } = anyGroups(id)
    const change = chosenGroups(id).blockers?.filter(({ courseId }) => !always?.some(blocker => blocker.courseId === courseId))
    return [id, {
      hours: [
        ...always ? [{ kind: "always" as const, blockers: always }] : [],
        // When all sure courses together leave no room, changing a group in one of them solves nothing.
        ...change && (!always || (always.length && change.length)) ? [{ kind: "change" as const, blockers: change }] : [],
      ],
      examPairs,
      considered: !isConsidered(course) ? [] : single.filter(({ id: rival, compare }) => {
        if (rival === id) return false
        const { blockers, examPairs } = compare(id)
        return !!blockers || examPairs.length > 0
      }).map(({ id }) => id),
    }]
  }))
}
