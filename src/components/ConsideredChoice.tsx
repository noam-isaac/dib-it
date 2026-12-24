import { Checkbox, Text } from "@mantine/core"
import { useState, type ReactNode } from "react"
import type { DibItCourse } from "../models"

/** Forms start from the sure courses. The student can still include the considered ones. */
const ConsideredChoice = ({ sure, considered, omitted = [], children }: {
  sure: DibItCourse[]; considered: DibItCourse[]; omitted?: string[]; children: (courses: DibItCourse[]) => ReactNode
}) => {
  const [all, setAll] = useState(false)
  return <>
    {considered.length > 0 && <Checkbox mb="sm" checked={all} onChange={event => setAll(event.currentTarget.checked)}
      label={`לכלול גם קורסים שסומנו ״אולי״ (${considered.length})`} />}
    {omitted.length > 0 && <Text size="sm" c="dimmed" mb="sm">לא ניתן לכלול בגלל נתונים סותרים במקור: {omitted.join(", ")}.</Text>}
    {children(all ? [...sure, ...considered] : sure)}
  </>
}

export default ConsideredChoice
