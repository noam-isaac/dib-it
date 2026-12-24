import { annualGroupIds, otherSemester } from "./annualCourses"
import type { DibIt, DibItCourse } from "./models"

/** Everything without the mark is a course the student is sure about, including all older schedules. */
export const isConsidered = (course: DibItCourse) => course.considering === true
export const sureCourses = (courses: readonly DibItCourse[]) => courses.filter(course => !isConsidered(course))
export const consideredCourses = (courses: readonly DibItCourse[]) => courses.filter(isConsidered)

export const removeCourse = (view: DibIt, semester: string, id: string): DibIt => ({ ...view, courses: { ...view.courses,
  [semester]: (view.courses?.[semester] ?? []).filter(course => course.id !== id),
} })

/** Swap a course with the next one of its own group. The saved list may hold courses of the other group between them. */
export const moveCourse = (courses: DibItCourse[], id: string, step: 1 | -1): DibItCourse[] => {
  const course = courses.find(item => item.id === id)
  const group = courses.filter(item => course && isConsidered(item) === isConsidered(course))
  const neighbor = course && group[group.indexOf(course) + step]
  return neighbor ? courses.map(item => item === course ? neighbor : item === neighbor ? course : item) : courses
}

/**
 * An annual course is one decision, so both of its semesters change together. The saved order stays as it is:
 * a changed order would conflict with the order on the student's other devices.
 */
export const setConsidered = (view: DibIt, semester: string, id: string, considering: boolean): DibIt => {
  const semesters = annualGroupIds(view, semester, id).length ? [semester, otherSemester(semester)] : [semester]
  return { ...view, courses: Object.fromEntries(Object.entries(view.courses ?? {}).map(([key, courses]) =>
    [key, semesters.includes(key) ? courses.map(course => {
      if (course.id !== id) return course
      const { considering: _, ...rest } = course
      return considering ? { ...rest, considering } : rest
    }) : courses])) }
}
