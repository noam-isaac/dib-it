import type { ReactNode } from "react"
import type { CourseClashes } from "../scheduleClashes"

/** Readable on any course color, so it brings its own background and a light edge. */
const Note = ({ severe, children }: { severe: boolean; children: ReactNode }) => (
  <div className="clash-note" style={severe ? { background: "var(--mantine-color-red-9)", color: "white" }
    : { background: "var(--mantine-color-yellow-4)", color: "black" }}>
    <i className="fa-solid fa-triangle-exclamation" aria-hidden="true" /> {children}
  </div>
)

const sitting = (moed: string) => moed ? `מועד ${moed}'` : "המבחן"

/** Red: one of the courses has to go. Yellow: changing a group solves it. */
const ClashNotes = ({ clashes: { hours, examPairs }, courseName }: { clashes: CourseClashes; courseName: (id: string) => string }) => {
  const names = hours?.courses.map(courseName).join(", ")
  return <>
    {hours && <Note severe={hours.kind === "always"}>
      {hours.kind === "change" ? names ? `משתלב רק אחרי החלפת קבוצה ב${names}` : "משתלב רק אחרי החלפת קבוצות בקורסים אחרים"
        : names ? `חופף ל${names} בכל בחירת קבוצות` : "אין בחירת קבוצות שמשלבת את הקורס עם כל השאר"}
    </Note>}
    {examPairs.map(({ own, exam, name }) => (
      <Note key={own.id + exam.id} severe>
        {sitting(own.moed)} {own.key === exam.key ? "באותו יום" : "בימים חופפים"} עם {sitting(exam.moed)} של {name} ({own.date.getDate()}.{own.date.getMonth() + 1})
      </Note>
    ))}
  </>
}

export default ClashNotes
