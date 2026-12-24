import { Checkbox } from "@mantine/core"
import { useState, type ReactNode } from "react"
import { consideredCourses, sureCourses } from "../considering"
import type { DibItCourse } from "../models"

/** Forms start from the sure courses. The student can still include the considered ones. */
const ConsideredChoice = ({ courses, children }: { courses: DibItCourse[]; children: (courses: DibItCourse[]) => ReactNode }) => {
  const [all, setAll] = useState(false)
  const considered = consideredCourses(courses)
  return <>
    {considered.length > 0 && <Checkbox mb="sm" checked={all} onChange={event => setAll(event.currentTarget.checked)}
      label={`לכלול גם קורסים בשיקול (${considered.length})`} />}
    {children(all ? courses : sureCourses(courses))}
  </>
}

export default ConsideredChoice
