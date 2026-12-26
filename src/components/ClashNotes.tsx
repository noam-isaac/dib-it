import type { ReactNode } from "react"
import type { Blocker } from "../planFit"
import type { CourseClashes } from "../scheduleClashes"
import { semesterName } from "../utilities"

const Note = ({ tone, children }: { tone: "red" | "yellow" | "calm"; children: ReactNode }) => (
  <div className="clash-line" data-tone={tone}>
    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" style={tone === "calm" ? undefined : { color: `var(--mantine-color-${tone}-6)` }} />
    <span>{children}</span>
  </div>
)

const sitting = (moed: string) => moed ? `מועד ${moed}'` : "המבחן"

/** Red: one of the courses has to go. Yellow: changing a group solves it. Calm, without a color: both courses are sure, so the student chose this. */
const ClashNotes = ({ clashes: { hours, examPairs }, semester, courseName, calm = false }: {
  clashes: CourseClashes; calm?: boolean; semester: string; courseName: (id: string) => string
}) => {
  /** An annual course may clash only in the semester that is not shown. */
  const blockerName = ({ courseId, slots, semester: scheduled }: Blocker) => {
    const semesters = slots.length ? slots.map(slot => slot.semester) : [scheduled]
    return courseName(courseId) + (semesters.includes(semester) ? "" : ` (${semesterName(semesters[0]!)})`)
  }
  return <>
    {hours.map(({ kind, blockers, more }, index) => {
      const names = blockers.map(blockerName).join(", ")
      return <Note key={index} tone={calm ? "calm" : kind === "always" ? "red" : "yellow"}>
        {kind === "change" ? names ? `משתלב רק אחרי החלפת קבוצה ב${names}${more ? " ובעוד קורס אחד לפחות" : ""}` : "משתלב רק אחרי החלפת קבוצות בקורסים אחרים"
          : names ? `חופף ל${names} בכל בחירת קבוצות` : "אין בחירת קבוצות שמשלבת את הקורס עם כל השאר"}
      </Note>
    })}
    {examPairs.map(({ own, exam, name }) => (
      <Note key={own.id + exam.id} tone={calm ? "calm" : "red"}>
        {sitting(own.moed)} {own.key === exam.key ? "באותו יום" : "בימים חופפים"} עם {sitting(exam.moed)} של {name} ({own.date.getDate()}.{own.date.getMonth() + 1})
      </Note>
    ))}
  </>
}

export default ClashNotes
