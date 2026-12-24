import { annualGroupIds, otherSemester } from "./annualCourses"
import type { DibIt, DibItCourse } from "./models"

/*
 * The app works with two lists: `view.courses` holds only courses the student is sure about, and
 * `view.considered` the undecided ones. Code that reads `courses` can therefore never count an undecided course by mistake.
 * Saved data keeps one list with a mark on each undecided course, so sync, backups and older versions keep every course.
 * `splitCourses` and `joinCourses` convert between the two, only where a plan is read and saved.
 */

/** Everything without the mark is a course the student is sure about, including all older schedules. */
export const isConsidered = (course: DibItCourse) => course.considering === true
export const sureCourses = (courses: readonly DibItCourse[]) => courses.filter(course => !isConsidered(course))
export const consideredCourses = (courses: readonly DibItCourse[]) => courses.filter(isConsidered)

const mapLists = (lists: DibIt["courses"], change: (list: DibItCourse[], semester: string) => DibItCourse[]) =>
  Object.fromEntries(Object.entries(lists ?? {}).map(([semester, list]) => [semester, change(list, semester)]))
const withLists = (view: DibIt, courses: DibIt["courses"], considered: DibIt["courses"]): DibIt => {
  const { considered: _, ...rest } = view
  const lists = Object.entries(considered ?? {}).filter(([, list]) => list.length)
  return { ...rest, courses, ...lists.length ? { considered: Object.fromEntries(lists) } : {} }
}

/** Saved list to the two lists of the app. A plan without undecided courses is returned as it is. */
export const splitCourses = (saved: DibIt): DibIt => Object.values(saved.courses ?? {}).some(list => list.some(isConsidered))
  ? withLists(saved, mapLists(saved.courses, sureCourses), mapLists(saved.courses, consideredCourses)) : saved

/** Both lists of one semester as one, where every course that did not change lists keeps its saved place. */
const joinSemester = (saved: DibItCourse[], sure: DibItCourse[], considered: DibItCourse[]): DibItCourse[] => {
  // A damaged copy can hold an ID twice. Its entries cannot be told apart, so keep all of them.
  if (new Set(saved.map(({ id }) => id)).size !== saved.length) return [...sure, ...considered.map(course => ({ ...course, considering: true }))]
  const courses = [...sure, ...considered.filter(({ id }) => !sure.some(course => course.id === id)).map(course => ({ ...course, considering: true }))]
  if (!saved.some(isConsidered) && !courses.some(isConsidered)) return courses
  const before = (id: string) => saved.find(course => course.id === id)
  const stayed = courses.filter(course => { const old = before(course.id); return old && isConsidered(old) === isConsidered(course) })
  const places = saved.filter(old => stayed.some(course => course.id === old.id))
  const placed = saved.flatMap(old => {
    const course = courses.find(({ id }) => id === old.id)
    if (!course || isConsidered(course) !== isConsidered(old)) return course ?? []
    // Courses may have been reordered inside their own list, so its places are filled in the list's order.
    return stayed.filter(item => isConsidered(item) === isConsidered(old))[places.filter(item => isConsidered(item) === isConsidered(old)).indexOf(old)] ?? []
  })
  return [...placed, ...courses.filter(({ id }) => !before(id))]
}
/** The two lists back to the saved one. */
export const joinCourses = (saved: DibIt["courses"], view: DibIt): DibIt["courses"] => view.courses || view.considered
  ? mapLists({ ...view.courses, ...view.considered }, (_, semester) =>
    joinSemester(saved?.[semester] ?? [], view.courses?.[semester] ?? [], view.considered?.[semester] ?? []))
  : undefined

/** Every course of a semester, for screens that show undecided courses too. They carry the mark. */
export const allCourses = (view: DibIt, semester = ""): DibItCourse[] => [...view.courses?.[semester] ?? [], ...view.considered?.[semester] ?? []]

const changeSemester = (view: DibIt, semester: string, change: (list: DibItCourse[]) => DibItCourse[]): DibIt => {
  const inSemester = (list: DibItCourse[], key: string) => key === semester ? change(list) : list
  return withLists(view, mapLists(view.courses, inSemester), mapLists(view.considered, inSemester))
}

/** Adding a course that is already in one of the lists changes nothing. */
export const addCourse = (view: DibIt, semester: string, id: string, considering = false): DibIt => {
  if (allCourses(view, semester).some(course => course.id === id)) return view
  const append = (lists: DibIt["courses"], course: DibItCourse) => ({ ...lists, [semester]: [...lists?.[semester] ?? [], course] })
  return considering ? withLists(view, view.courses, append(view.considered, { id, considering }))
    : { ...view, courses: append(view.courses, { id }) }
}
export const changeCourse = (view: DibIt, semester: string, id: string, change: (course: DibItCourse) => DibItCourse): DibIt =>
  changeSemester(view, semester, list => list.map(course => course.id === id ? change(course) : course))
export const removeCourse = (view: DibIt, semester: string, id: string): DibIt =>
  changeSemester(view, semester, list => list.filter(course => course.id !== id))

/** Swap a course with the next one in its own list. */
export const moveCourse = (view: DibIt, semester: string, id: string, step: 1 | -1): DibIt =>
  changeSemester(view, semester, list => {
    const index = list.findIndex(course => course.id === id)
    const course = list[index], neighbor = list[index + step]
    return course && neighbor ? list.map(item => item === course ? neighbor : item === neighbor ? course : item) : list
  })

/** Move a course to the other list. An annual course is one decision, so both of its semesters change together. */
export const setConsidered = (view: DibIt, semester: string, id: string, considering: boolean): DibIt =>
  (annualGroupIds(view, semester, id).length ? [semester, otherSemester(semester)] : [semester]).reduce((current, key) => {
    const found = allCourses(current, key).filter(item => item.id === id)
    if (found.every(course => isConsidered(course) === considering)) return current
    const changed = found.map(({ considering: _, ...course }) => considering ? { ...course, considering } : course)
    const removed = removeCourse(current, key, id)
    const append = (lists: DibIt["courses"]) => ({ ...lists, [key]: [...lists?.[key] ?? [], ...changed] })
    return considering ? withLists(removed, removed.courses, append(removed.considered)) : withLists(removed, append(removed.courses), removed.considered)
  }, view)
