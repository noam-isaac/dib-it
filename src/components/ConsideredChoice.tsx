import { Checkbox } from "@mantine/core"
import { useState, type ReactNode } from "react"
import { consideredCourses, settledCourses } from "../considering"
import type { DibItCourse } from "../models"

/** Forms start from the sure courses. The student can still include the considered ones. */
const ConsideredChoice = ({ courses, children }: { courses: DibItCourse[]; children: (courses: DibItCourse[]) => ReactNode }) => {
  const [all, setAll] = useState(false)
  const chosen = settledCourses(courses)
  return <>
    {chosen.length < courses.length && <Checkbox mb="sm" checked={all} onChange={event => setAll(event.currentTarget.checked)}
      label={`לכלול גם קורסים בשיקול (${consideredCourses(courses).length})`} />}
    {children(all ? courses : chosen)}
  </>
}

export default ConsideredChoice
