import { booleanSchema } from "../schemas"
import { type CSSProperties, type Ref } from "react"
import { selectedGroups, selectedCatalogConflicts } from "../catalog"
import { useColorScheme } from "@mantine/hooks"
import {
  CalendarEvent,
  DaySchedule,
  ScheduleTheme,
  ScheduleView,
  createTheme,
  themes as baseThemes,
} from "react-schedule-view/dist/index"
import { useCourseInfo } from "../CourseInfoContext"
import { useLocalStorage } from "../hooks"
import { useDibIt } from "../models"
import { getColor, getMarkColor, parseTime } from "../utilities"
import { allCourses, isConsidered } from "../considering"
import { useCourseFocus } from "../CourseFocusContext"

interface CourseEvent extends CalendarEvent {
  id: string
  day: string | undefined
  considering: boolean
  mark: string
  /** A considered course that shares hours with a sure one. */
  loud: boolean
}

/** A considered course is a paler version of the same tile; index.css does the parts inside it.
 * An outline marks its clash with a sure course, because it stays above the tile's own colors. */
const tileStyle = (name: "google" | "apple") => ({
  eventTiles: (event: CalendarEvent, theme: ScheduleTheme): CSSProperties => {
    const { considering, mark, loud } = event as CourseEvent
    const base = baseThemes[name].style?.eventTiles
    // The Apple theme draws its fill inside the tile, where only index.css reaches.
    const pale = { "--considered": mark, color: "var(--mantine-color-text)", ...name === "google"
      ? { background: `color-mix(in srgb, ${mark} 16%, var(--mantine-color-body))` } : { "--inner-fill": "pale", background: "none" } }
    return {
      ...typeof base === "function" ? base(event, theme) : base,
      ...considering ? pale : {},
      ...loud ? { outline: "1.5px solid var(--mantine-color-red-6)", outlineOffset: -1.5 } : {},
    }
  },
})

const googleWideScheduleTheme = createTheme("google", {
  style: tileStyle("google"),
  hourHeight: "var(--schedule-hour-height, 85px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const googleCompactScheduleTheme = createTheme("google", {
  style: tileStyle("google"),
  hourHeight: "var(--schedule-hour-height, 65px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const wideScheduleTheme = createTheme("apple", {
  style: tileStyle("apple"),
  hourHeight: "var(--schedule-hour-height, 85px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const compactScheduleTheme = createTheme("apple", {
  style: tileStyle("apple"),
  hourHeight: "var(--schedule-hour-height, 65px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const themes: Record<
  string,
  [ScheduleTheme<CalendarEvent>, ScheduleTheme<CalendarEvent>]
> = {
  google: [googleCompactScheduleTheme, googleWideScheduleTheme],
  apple: [compactScheduleTheme, wideScheduleTheme],
}

const Schedule = ({ exportRef }: { exportRef: Ref<HTMLDivElement> }) => {
  const { revealCourse } = useCourseFocus()
  const courseInfo = useCourseInfo()
  const [compactView] = useLocalStorage({
    schema: booleanSchema,
    key: "Compact View",
    defaultValue: false,
  })
  const [dibIt] = useDibIt()
  const colorScheme = useColorScheme()

  const currentCourses = allCourses(dibIt, dibIt.semester)

  const lessons = currentCourses.flatMap(course => selectedGroups(course, courseInfo[course.id])
    .flatMap(group => group.status === "ready" ? (group.data.lessons ?? []).flatMap(lesson => {
      const times = lesson.time?.split("-")
      if (times?.length !== 2) return []
      const start = parseTime(times[0]), end = parseTime(times[1])
      if (start === undefined || end === undefined || end <= start) return []
      return [{
        day: lesson.day,
        startTime: start / 60,
        endTime: end / 60,
        title: `${courseInfo[course.id]?.name}${lesson.type ? ` (${lesson.type})` : ""}`,
        description: [lesson.building, lesson.room, group.data.lecturer].filter(Boolean).join(" · "),
        id: course.id,
        considering: isConsidered(course),
        color: getColor(course),
        mark: getMarkColor(course),
      }]
    }) : []))
  const events = lessons.map((event): CourseEvent => ({ ...event, loud: event.considering && lessons.some(other => !other.considering && other.id !== event.id
    && other.day === event.day && other.startTime < event.endTime && event.startTime < other.endTime) }))
  const data: DaySchedule<CourseEvent>[] = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי"].map((name, day) => ({
    name, events: events.filter(event => event.day === "אבגדהו"[day]),
  }))
  const conflicts = selectedCatalogConflicts(currentCourses.filter(course => !isConsidered(course)), courseInfo)
  const consideredConflicts = selectedCatalogConflicts(currentCourses.filter(isConsidered), courseInfo)

  return (
    <div
      className="schedule"
      data-theme={dibIt.theme ?? "apple"}
      style={{
        width: "100%",
        maxWidth: "100%",
        overflowX: "auto",
        overflowY: "clip",
      }}
    >
      <div
        dir="rtl"
        id="schedule-container"
        ref={exportRef}
        className={compactView ? "" : "wide"}
        style={{ minWidth: compactView ? undefined : 600, maxWidth: "100%" }}
      >
        {conflicts.length > 0 && <p role="alert" style={{ padding: 8 }}>
          המערכת וסך השעות חלקיים: נתוני קבוצות {conflicts.join(", ")} סותרים במקור.
          הבחירות נשמרו, אך לא ניתן להציג את השיעורים או לייצא עד לתיקון הנתונים או ביטול הבחירה בקבוצות אלה.
        </p>}
        {consideredConflicts.length > 0 && <p style={{ padding: 8, fontSize: 13 }}>
          קורסים בשיקול שלא ניתן להציג את כל שיעוריהם, כי הנתונים סותרים במקור: {consideredConflicts.join(", ")}.
        </p>}
        <ScheduleView
          darkMode={colorScheme === "dark"}
          theme={
            compactView
              ? (themes[dibIt.theme ?? "apple"] ?? [compactScheduleTheme, wideScheduleTheme])[0]
              : (themes[dibIt.theme ?? "apple"] ?? [compactScheduleTheme, wideScheduleTheme])[1]
          }
          daySchedules={data}
          viewStartTime={8}
          viewEndTime={20}
          handleEventClick={event => revealCourse((event as CourseEvent).id, true)}
        />
      </div>
    </div>
  )
}

export default Schedule
