import { Button, Group, Text, Tooltip } from "@mantine/core"
import { Calendar } from "@mantine/dates"
import { useState } from "react"
import dayjs from "dayjs"
import ExamSearch from "./ExamSearch"
import ExamDataNotice from "./ExamDataNotice"
import { collectExams, type CourseExam } from "../exams"
import { useCourseInfo } from "../CourseInfoContext"
import { consideredCourses, settledCourses, isConsidered, sureCourses } from "../considering"
import { compareExams, examPairsForDisplay, planSemester } from "../planFit"
import { useDibIt } from "../models"
import { MILLISECONDS_IN_DAY, getColor } from "../utilities"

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

/** Loud when a sure exam shares its day, and loudest between two sure exams. */
const dayBorder = (exams: CourseExam[]) => {
  const sure = exams.filter(exam => !isConsidered(exam.course)).length
  return sure > 1 ? "3px solid red" : sure === 1 ? "2px dashed red" : "1.5px dashed var(--mantine-color-dimmed)"
}

const PersonalExams = ({ onDateClick }: { onDateClick: (date: string) => void }) => {
  const courseInfo = useCourseInfo()
  const [dibIt] = useDibIt()

  const currentCourses = (dibIt.courses ?? {})[dibIt.semester ?? ""] ?? []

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

  // Gaps are between exams the student will surely sit. Each considered course is measured against them on its own.
  const strip = collectExams(settledCourses(currentCourses), courseInfo)
  const sure = planSemester(dibIt.semester ?? "", courseInfo, sureCourses(currentCourses))
  const consideredGaps = consideredCourses(currentCourses).flatMap(course => {
    const pair = examPairsForDisplay(compareExams({ id: course.id, annual: [] }, sure)).find(pair => pair.impact === 3)
    return pair ? [{ course, pair }] : []
  }).sort((a, b) => b.pair.days - a.pair.days)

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
            {isConsidered(course) && <Text span c="dimmed" size="sm"> (בשיקול)</Text>}
            {type && ` · ${type}`}
          </p>
        ))}
        <h3 style={{ marginTop: 10, marginBottom: 10 }}>הפרשי ימים</h3>
        <div dir="ltr" style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
          {strip.map(({ id, course, date }, index) => (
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
                          (strip[index - 1]?.date.getTime() ??
                            date.getTime())) /
                          MILLISECONDS_IN_DAY,
                      )}
                </div>
              </Tooltip>
            </div>
          ))}
        </div>
        {consideredGaps.length > 0 && <>
          <h3 style={{ marginTop: 10 }}>קורסים בשיקול</h3>
          <Text size="sm" c="dimmed">המרווח בין מועד א' של כל קורס למועד א' הקרוב ביותר בקורס בטוח</Text>
          {consideredGaps.map(({ course, pair: { days, name } }) => (
            <p key={course.id}>
              <span style={{ color: getColor(course) }}>{courseInfo[course.id]?.name}</span>:{" "}
              {days === 0 ? <b>באותו יום כמו {name}</b> : `${days === 1 ? "יום" : `${days} ימים`} מ${name}`}
            </p>
          ))}
        </>}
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
                    (exams.every(exam => isConsidered(exam.course)) ? "מבחנים בשיקול: " : "התנגשות בין ") +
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
                      ...isConsidered(first.course) ? { boxShadow: `inset 0 0 0 1.5px ${getColor(first.course)}` }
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
