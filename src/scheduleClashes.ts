import type { CatalogCourses } from "./catalog"
import { selectedGroups } from "./catalog"
import { consideredCourses, isConsidered, sureCourses } from "./considering"
import type { DibItCourse } from "./models"
import { acceptedClashes, compareExams, groupType, jointSchedule, lessonFit, planSemester, type AcceptedClash, type Blocker, type ExamPair } from "./planFit"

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
   * more: changing only these courses would make them clash with another sure course, so that one has to change too.
   */
  hours: { kind: "always" | "change"; blockers: Blocker[]; more?: true }[]
  /** Sittings on the day of a sure course's exam, where at least one of the two is a first sitting. */
  examPairs: ExamPair[]
  /** For a considered course: the other considered courses that cannot be taken with it. */
  considered: string[]
}

const sameDay = (pair: ExamPair) => pair.days === 0 && pair.impact >= 2

/** These courses as if their chosen groups were final, except the free ones. A lesson type without a choice stays open. */
const withChosenGroups = (courses: DibItCourse[], catalog: CatalogCourses, free: readonly string[]): CatalogCourses =>
  Object.fromEntries(courses.map(course => {
    const info = catalog[course.id]
    if (free.includes(course.id)) return [course.id, info]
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
 * One rule decides every clash: only a sure course can be in the way.
 * Between a sure and a considered course, only the considered one therefore clashes.
 * The other semester of the year counts for annual courses, which have to fit in both.
 */
export const scheduleClashes = (shown: ScheduleSemester, other?: ScheduleSemester,
  annualGroups: (id: string) => readonly string[] = () => []): Record<string, CourseClashes> => {
  /** Without a list of free courses, every scheduled course may change its groups. */
  const planWith = (pick: (courses: DibItCourse[]) => DibItCourse[], free?: readonly string[]) => {
    const plan = ({ semester, catalog, courses }: ScheduleSemester) => planSemester(semester,
      free ? withChosenGroups(pick(courses), catalog, free) : catalog, pick(courses), annualGroups)
    const current = plan(shown), next = other && plan(other)
    return { current, next, joint: next && jointSchedule(current, next) }
  }
  const compareWith = (pick: (courses: DibItCourse[]) => DibItCourse[], free?: readonly string[], clashes?: AcceptedClash) => {
    const { current, next, joint } = planWith(pick, free)
    // The compared course can still change its own group, so it is read from the full catalog.
    const here = { ...current, catalog: shown.catalog }, there = next && other && { ...next, catalog: other.catalog }
    return (id: string) => {
      const candidate = { id, annual: there ? annualGroups(id) : [] }
      const fit = shown.catalog[id] && lessonFit(candidate, here, there, joint, clashes)
      return {
        blockers: fit?.status === "clash" ? fit.blockers : undefined,
        examPairs: compareExams(candidate, here, there).issues.filter(sameDay),
      }
    }
  }
  const anyGroups = compareWith(sureCourses), chosenGroups = compareWith(sureCourses, [])
  const chosen = planWith(sureCourses, [])
  const existing = acceptedClashes(chosen.joint?.scheduled ?? chosen.current.scheduled)
  /** What is left to say about sure courses whose chosen groups are in the way, beside those that always are. */
  const changes = (id: string, always: Blocker[], blockers: Blocker[]): CourseClashes["hours"] => {
    const settled: AcceptedClash = (a, b) => existing(a, b)
      || always.some(({ courseId }) => a === id && b === courseId || b === id && a === courseId)
    const solves = (free?: string[]) => !compareWith(sureCourses, free, settled)(id).blockers
    if (blockers.length && solves(blockers.map(({ courseId }) => courseId))) return [{ kind: "change", blockers }]
    return solves() ? [{ kind: "change", blockers, ...blockers.length ? { more: true as const } : {} }] : [{ kind: "always", blockers: [] }]
  }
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
        ...change && (!always || (always.length && change.length)) ? changes(id, always ?? [], change) : [],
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
