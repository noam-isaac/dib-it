import { Button, Group, Text, Tooltip } from "@mantine/core"
import { Calendar } from "@mantine/dates"
import { useState } from "react"
import dayjs from "dayjs"
import ExamSearch from "./ExamSearch"
import ExamDataNotice from "./ExamDataNotice"
import { collectExams, type CourseExam } from "../exams"
import { useCourseInfo } from "../CourseInfoContext"
import { allCourses, isConsidered } from "../considering"
import { useDibIt } from "../models"
import { MILLISECONDS_IN_DAY, getColor, getMarkColor } from "../utilities"

const DAYS = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"]
const DAY_LETTERS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"]
const MONTHS = [
  "ינואר",
  "פברואר",
  "מרץ",
  "אפריל",
  "מאי",
  "יוני",
  "יולי",
  "אוגוסט",
  "ספטמבר",
  "אוקטובר",
  "נובמבר",
  "דצמבר",
]

const stringifyDate = (d: Date) => {
  return d.getDate() + "/" + (d.getMonth() + 1)
}

/** The frame of a day with several exams: loudest between two sure ones, quiet when none of them is sure. */
const dayBorder = (exams: CourseExam[]) => {
  const sure = exams.filter(exam => !isConsidered(exam.course)).length
  return sure > 1 ? "3px solid red" : sure === 1 ? "1.5px solid var(--mantine-color-red-6)" : "1.5px solid var(--mantine-color-default-border)"
}

const PersonalExams = ({ onDateClick }: { onDateClick: (date: string) => void }) => {
  const courseInfo = useCourseInfo()
  const [dibIt] = useDibIt()

  const currentCourses = allCourses(dibIt, dibIt.semester)

  const examDates = collectExams(
    currentCourses,
    courseInfo,
  )
  const dateToExams: Record<string, CourseExam[]> = {}
  for (const exam of examDates) {
    (dateToExams[exam.key] ??= []).push(exam)
  }
  const firstExam = examDates[0]?.date
  const lastExam =
    examDates[examDates.length - 1]?.date

  // Gaps are between exams the student will surely sit.
  const sureExams = collectExams(dibIt.courses?.[dibIt.semester ?? ""] ?? [], courseInfo)

  if (!firstExam) {
    return <><ExamDataNotice courses={currentCourses} /><Text c="dimmed" my="md">אין מבחנים להצגה. בחרו קבוצות לימוד בקורסים שבמערכת.</Text></>
  }

  return (
    <>
    <ExamDataNotice courses={currentCourses} />
    <div
      className="adaptive-flex"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <div
        style={{
          marginTop: 20,
          marginBottom: 20,
        }}
      >
        {examDates.map(({ id, course, date, moed, type }) => (
          <p key={id}>
            {date.toLocaleString("he").split(",")[0]} ({DAYS[date.getDay()]})
            מועד {moed}' ב-
            <span style={{ color: getColor(course) }}>
              {courseInfo[course.id]?.name}
            </span>
            {isConsidered(course) && <Text span c="dimmed" size="sm"> (אולי)</Text>}
            {type && ` · ${type}`}
          </p>
        ))}
        {sureExams.length > 0 && <h3 style={{ marginTop: 10, marginBottom: 10 }}>הפרשי ימים</h3>}
        <div dir="ltr" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {sureExams.map(({ id, course, date }, index) => (
            <div key={id} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              {index > 0 && <span>→</span>}
              <Tooltip label={courseInfo[course.id]?.name}>
                <div
                  style={{
                    backgroundColor: getColor(course),
                    padding: 5,
                    paddingRight: 10,
                    paddingLeft: 10,
                    borderRadius: 10,
                  }}
                >
                  {index === 0
                    ? stringifyDate(date)
                    : Math.round(
                        (date.getTime() -
                          (sureExams[index - 1]?.date.getTime() ??
                            date.getTime())) /
                          MILLISECONDS_IN_DAY,
                      )}
                </div>
              </Tooltip>
            </div>
          ))}
        </div>
      </div>
      <Calendar
        key={firstExam.getTime()}
        firstDayOfWeek={0}
        weekendDays={[]}
        getDayProps={(day) => ({ onClick: () => onDateClick(day), "aria-label": `חיפוש מבחנים בתאריך ${day}` })}
        maxLevel="month"
        defaultDate={firstExam}
        minDate={firstExam}
        maxDate={lastExam ?? firstExam}
        monthLabelFormat={(m) =>
          `${MONTHS[dayjs(m).month()]} ${dayjs(m).year()}`
        }
        weekdayFormat={(d) => DAY_LETTERS[dayjs(d).day()] + "'"}
        renderDay={(d) => {
          const day = dayjs(d).date()
          const exams = dateToExams[d]
          const first = exams?.[0]
          if (exams && first) {
            if (exams.length > 1) {
              return (
                <Tooltip
                  label={
                    (exams.every(exam => isConsidered(exam.course)) ? "מבחנים בקורסי ״אולי״: " : "התנגשות בין ") +
                    exams.map((e) => courseInfo[e.course.id]?.name).join(", ")
                  }
                >
                  <div
                    style={{
                      border: dayBorder(exams),
                      width: 30,
                      height: 30,
                      textAlign: "center",
                      padding: 2,
                      borderRadius: 5,
                    }}
                  >
                    {day}
                  </div>
                </Tooltip>
              )
            } else {
              return (
                <Tooltip
                  label={`${courseInfo[first.course.id]?.name} (מועד ${
                    first.moed
                  })`}
                >
                  <div
                    style={{
                      ...isConsidered(first.course) ? { backgroundColor: `color-mix(in srgb, ${getMarkColor(first.course)} 18%, transparent)` }
                        : { backgroundColor: getColor(first.course), color: "white" },
                      width: 30,
                      height: 30,
                      textAlign: "center",
                      padding: 5,
                      borderRadius: 5,
                    }}
                  >
                    {day}
                  </div>
                </Tooltip>
              )
            }
          }

          return <div>{day}</div>
        }}
      />
    </div>
    </>
  )
}

const Exams = () => {
  const [searchDate, setSearchDate] = useState<string | null>(null)
  return (
    <>
      <Group justify="flex-end" className="dont-print">
        <Button
          variant="subtle" color="gray"
          size="sm"
          onClick={() => setSearchDate(searchDate === null ? "" : null)}
        >
          {searchDate === null
            ? "חיפוש קורסים לפי תאריך בחינה"
            : "חזרה למבחנים שלי"}
        </Button>
      </Group>
      {searchDate === null ? (
        <PersonalExams onDateClick={setSearchDate} />
      ) : (
        <ExamSearch initialDate={searchDate} />
      )}
    </>
  )
}
export default Exams
