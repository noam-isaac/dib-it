import { annualGroupIds, otherSemester } from "./annualCourses"
import type { DibIt, DibItCourse } from "./models"

/** Everything without the mark is a course the student is sure about, including all older schedules. */
export const isConsidered = (course: DibItCourse) => course.considering === true
export const sureCourses = (courses: readonly DibItCourse[]) => courses.filter(course => !isConsidered(course))
/** What the calendar, the forms and the exam gaps count on: the sure courses, or everything while nothing is sure yet. */
export const settledCourses = (courses: DibItCourse[]) => courses.some(course => !isConsidered(course)) ? sureCourses(courses) : courses
export const consideredCourses = (courses: readonly DibItCourse[]) => courses.filter(isConsidered)

/** An annual course is one decision, so both of its semesters change together. */
export const setConsidered = (view: DibIt, semester: string, id: string, considering: boolean): DibIt => {
  const semesters = annualGroupIds(view, semester, id).length ? [semester, otherSemester(semester)] : [semester]
  return { ...view, courses: Object.fromEntries(Object.entries(view.courses ?? {}).map(([key, courses]) =>
    [key, semesters.includes(key) ? courses.map(course => {
      if (course.id !== id) return course
      const { considering: _, ...rest } = course
      return considering ? { ...rest, considering } : rest
    }) : courses])) }
}
