import { booleanSchema } from "../schemas"
import { type Ref } from "react"
import { selectedGroups, selectedCatalogConflicts } from "../catalog"
import { useColorScheme } from "@mantine/hooks"
import {
  CalendarEvent,
  DaySchedule,
  ScheduleTheme,
  ScheduleView,
  createTheme,
} from "react-schedule-view/dist/index"
import { useCourseInfo } from "../CourseInfoContext"
import { useLocalStorage } from "../hooks"
import { useDibIt } from "../models"
import { getColor, parseTime } from "../utilities"
import { isConsidered } from "../considering"
import { useCourseFocus } from "../CourseFocusContext"

interface CourseEvent extends CalendarEvent {
  id: string
  day: string | undefined
  considering: boolean
  /** Shares hours with a sure course. */
  loud: boolean
}

/** Considered courses are hollow and dashed. An outline does not move the text, and it stays above the tile's own colors. */
const tileStyle = (event: CalendarEvent) => {
  const { color, considering, loud } = event as CourseEvent
  return {
    ...considering ? { backgroundColor: "transparent", border: `1.5px dashed ${color}`,
      color: `color-mix(in srgb, ${color} 60%, var(--mantine-color-text))` } : {},
    ...loud ? { outline: "3px solid var(--mantine-color-red-7)", outlineOffset: -3 } : {},
  }
}
const base = createTheme("apple", {})
const google = createTheme("google", {})
const AppleTile = base.customTileComponent!
const Tile = ({ event, darkMode }: { event: CalendarEvent; darkMode?: boolean }) => (event as CourseEvent).considering
  ? <div style={{ height: "100%", padding: 5, overflow: "auto" }}>
      {/* The stylesheet hides the first line of every tile, which is the hour in the library's own tiles. */}
      <div />
      <div style={{ fontWeight: "bold", fontSize: "0.8rem", lineHeight: 1.2 }}>{event.title}</div>
      <div style={{ fontSize: "0.8rem", marginTop: "0.25rem" }}>{event.description}</div>
    </div>
  : <AppleTile event={event} darkMode={darkMode ?? false} />
// The library types a partial theme as if functions and components could be partial too.
const appleCourses = {
  customTileComponent: Tile as object,
  style: { eventTiles: (event: CalendarEvent) => ({ ...base.style?.eventTiles as object, ...tileStyle(event) }) },
}
const googleCourses = {
  style: { eventTiles: (event: CalendarEvent, theme: ScheduleTheme) => ({
    ...(google.style?.eventTiles as (event: CalendarEvent, theme: ScheduleTheme) => object)(event, theme), ...tileStyle(event) }) },
}

const googleWideScheduleTheme = createTheme("google", {
  ...googleCourses,
  hourHeight: "var(--schedule-hour-height, 85px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const googleCompactScheduleTheme = createTheme("google", {
  ...googleCourses,
  hourHeight: "var(--schedule-hour-height, 65px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const wideScheduleTheme = createTheme("apple", {
  ...appleCourses,
  hourHeight: "var(--schedule-hour-height, 85px)",
  minorGridlinesPerHour: 1,
  timeFormatter: (hour: number) => hour.toString() + ":00",
})

const compactScheduleTheme = createTheme("apple", {
  ...appleCourses,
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

  const currentCourses = (dibIt.courses ?? {})[dibIt.semester ?? ""] ?? []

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
        description: [isConsidered(course) && "בשיקול", lesson.building, lesson.room, group.data.lecturer].filter(Boolean).join(" · "),
        id: course.id,
        considering: isConsidered(course),
        color: getColor(course),
      }]
    }) : []))
  const events = lessons.map((event): CourseEvent => ({ ...event, loud: lessons.some(other => !other.considering && other.id !== event.id
    && other.day === event.day && other.startTime < event.endTime && event.startTime < other.endTime) }))
  const data: DaySchedule<CourseEvent>[] = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי"].map((name, day) => ({
    name, events: events.filter(event => event.day === "אבגדהו"[day]),
  }))
  const conflicts = selectedCatalogConflicts(currentCourses, courseInfo)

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
