import dayjs from "dayjs"
import timezone from "dayjs/plugin/timezone"
import utc from "dayjs/plugin/utc"

dayjs.extend(utc)
dayjs.extend(timezone)

const jerusalemDay = (date: Date) => dayjs(date).tz("Asia/Jerusalem").format("YYYY-MM-DD")
/** Feed dates are calendar days without a time zone, so they are read and formatted in the same local zone. */
const feedDay = (value: string | undefined) => {
  const date = value ? dayjs(value) : undefined
  return date?.isValid() ? date.format("YYYY-MM-DD") : undefined
}

/** The semester running on this date, otherwise the next one. The feed's own value is used only when no dates apply. */
export const findCurrentSemester = (info: GeneralInfo, date: Date) => {
  const today = jerusalemDay(date)
  const [current] = Object.entries(info.semesters ?? {}).flatMap(([semester, dates]) => {
    const start = feedDay(dates.startDate), end = feedDay(dates.endDate)
    return start && end && start <= end && today <= end ? [{ semester, start }] : []
  }).sort((a, b) => a.start < b.start ? -1 : a.start > b.start ? 1 : 0)
  return current?.semester ?? info.currentSemester
}

/** The current semester may still be ahead, between semesters. Without a start date, assume that it has begun. */
export const hasSemesterStarted = (info: GeneralInfo, semester: string, date: Date) => {
  const start = feedDay(info.semesters?.[semester]?.startDate)
  return start ? start <= jerusalemDay(date) : semester <= (findCurrentSemester(info, date) ?? "")
}
