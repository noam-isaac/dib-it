import { useEffect, useRef } from "react"
import { useCourseFocus } from "../CourseFocusContext"
import { dataUrls } from "../dataUrls"
import { allTimeCoursesSchema, gradesSchema } from "../schemas"
import { isConsidered, setConsidered } from "../considering"
import type { CourseClashes } from "../scheduleClashes"
import ClashNotes from "./ClashNotes"
import { ActionIcon, Alert, Loader, Badge, Button, Checkbox, ColorInput, Tooltip } from "@mantine/core"
import { useCourseInfo } from "../CourseInfoContext"
import { useURLValue } from "../hooks"
import { useDibIt } from "../models"
import { annualGroupIds } from "../annualCourses"
import {
  checkPrerequisites,
  getColor,
  getDefaultColor,
  getPastAndPresentCourses,
  SEMESTERS_TO_NUMBER,
  sumHours,
} from "../utilities"

export interface CourseCardProps {
  index: number
  semester: string
  compactView: boolean
  clashes: CourseClashes | undefined
}

const CourseCard = ({ index, semester, compactView, clashes }: CourseCardProps) => {
  const [allTimeCourseInfo, loadingCourses, courseLoad] = useURLValue(
    dataUrls.courses, allTimeCoursesSchema
  )
  const [gradeInfo, loadingGrades, gradeLoad] = useURLValue(
    dataUrls.grades, gradesSchema
  )
  const [dibIt, setDibIt] = useDibIt()
  const courses = dibIt.courses?.[semester] ?? []
  const course = courses[index]

  const courseInfo = useCourseInfo()
  const cardRef = useRef<HTMLDivElement>(null)
  const groupRef = useRef<HTMLInputElement>(null)
  const { request, complete } = useCourseFocus()
  const ready = !loadingCourses && !loadingGrades && !courseLoad.failed && !gradeLoad.failed
  useEffect(() => {
    if (!ready || !request || request.courseId !== course?.id || !cardRef.current) return
    // A later interaction (including opening a dialog) cancels the pending focus.
    if (document.activeElement === request.origin) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "center" })
      groupRef.current?.focus({ preventScroll: true })
      if (request.highlight) cardRef.current.animate([{ scale: 1 }, { scale: 1.03 }, { scale: 1 }], { duration: 500 })
    }
    complete(request)
  }, [ready, request, course?.id, complete])
  if (!course) return null
  const annualGroups = annualGroupIds(dibIt, semester, course.id)
  if (courseLoad.failed || gradeLoad.failed) return <Alert color="red" role="alert">
    לא ניתן לטעון את פרטי הקורס {course.id}.
    <Button variant="subtle" color="gray" onClick={() => { courseLoad.retry(); gradeLoad.retry() }}>ניסיון נוסף</Button>
  </Alert>
  if (loadingCourses || loadingGrades) return <div role="status" aria-label="טוען פרטי קורס"><Loader size="sm" /></div>

  const courseColor = getColor(course)
  const hasHours = sumHours(courseInfo, { semester, courses: { [semester]: [course] } }) > 0
  const considering = isConsidered(course)
  const textColor = hasHours && !considering ? "white" : "var(--mantine-color-text)"

  let sum = 0
  let count = 0
  for (const semester of Object.values(gradeInfo[course.id] ?? {})) {
    for (const group of Object.values(semester)) {
      for (const grades of group) {
        if (grades.mean != null && grades.mean !== 0) {
          sum += grades.mean
          count++
        }
      }
    }
  }

  const courseName = (id: string) => courseInfo[id]?.name ?? id
  const mark = (value: boolean) => setDibIt(current => setConsidered(current, semester, course.id, value))
  // A quiet icon is enough until one of two courses has to go; then the mark is offered in words.
  const clashing = !!clashes && (clashes.hours?.kind === "always" || clashes.examPairs.length > 0)

  const year = parseInt(semester.slice(0, 4), 10)
  const imsYear = year - 1

  const [pastCourses, pastAndPresentCourses] = getPastAndPresentCourses(
    dibIt,
    semester
  )
  const prerequisitesIssue = checkPrerequisites(
    courseInfo[course.id]?.prerequisites,
    pastCourses,
    pastAndPresentCourses,
    (courseId) => `${allTimeCourseInfo[courseId]?.name} (${courseId})`
  )

  return (
    <div
      ref={cardRef}
      id={`course-${course.id}`}
      key={course.id}
      className="card"
      style={{
        backgroundColor: hasHours && considering ? `color-mix(in srgb, ${courseColor} 12%, var(--mantine-color-default))` : hasHours ? courseColor : "var(--mantine-color-default)",
        boxShadow: hasHours && !considering ? `${courseColor}77 0px 5px 4px 0px` : "none",
        border: hasHours && considering ? `2px dashed ${courseColor}` : hasHours ? "2px solid transparent" : "2px dashed var(--mantine-color-dimmed)",
        color: textColor,
        padding: 8,
        borderRadius: 10,
        marginBottom: 15,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          marginBottom: 5,
        }}
      >
        <b>{`${courseInfo[course.id]?.name ?? allTimeCourseInfo[course.id]?.name ?? "קורס לא זמין בסמסטר"} (${course.id})`}</b>
        <div style={{ flexGrow: 1 }} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginInlineEnd: 10,
            fontSize: 12,
          }}
        >
          {index !== 0 && (
            <ActionIcon
              variant="transparent" color={textColor} aria-label="הזזת הקורס למעלה"
              className="fa-solid fa-chevron-up"
              style={{ cursor: "pointer" }}
              onClick={() => {
                setDibIt(current => {
                  const latest = current.courses?.[semester] ?? []
                  const position = latest.findIndex(item => item.id === course.id)
                  const adjacent = position - 1
                  const selected = latest[position]
                  const neighbor = latest[adjacent]
                  if (!selected || !neighbor) return current
                  return { ...current, courses: { ...current.courses,
                    [semester]: latest.map((item, index) => index === position ? neighbor : index === adjacent ? selected : item),
                  } }
                })
              }}
            />
          )}
          {index !== courses.length - 1 && (
            <ActionIcon
              variant="transparent" color={textColor} aria-label="הזזת הקורס למטה"
              className="fa-solid fa-chevron-down"
              style={{
                cursor: "pointer",
              }}
              onClick={() => {
                setDibIt(current => {
                  const latest = current.courses?.[semester] ?? []
                  const position = latest.findIndex(item => item.id === course.id)
                  const adjacent = position + 1
                  const selected = latest[position]
                  const neighbor = latest[adjacent]
                  if (!selected || !neighbor) return current
                  return { ...current, courses: { ...current.courses,
                    [semester]: latest.map((item, index) => index === position ? neighbor : index === adjacent ? selected : item),
                  } }
                })
              }}
            />
          )}
        </div>
        {!considering && !clashing && <Tooltip label="עוד לא החלטתם? סימון בשיקול">
          <ActionIcon variant="transparent" color={textColor} aria-label="סימון בשיקול"
            className="fa-solid fa-scale-balanced" onClick={() => mark(true)} />
        </Tooltip>}
        <Tooltip label="הסרת הקורס">
          <ActionIcon
            variant="transparent" color={textColor} aria-label="הסרת הקורס"
            className="fa-solid fa-trash"
            style={{ cursor: "pointer" }}
            onClick={() => {
              setDibIt(current => ({ ...current, courses: { ...current.courses,
                [semester]: (current.courses?.[semester] ?? []).filter(item => item.id !== course.id),
              } }))
            }}
          />
        </Tooltip>
      </div>
      {clashes && <ClashNotes clashes={clashes} courseName={courseName} />}
      {!!clashes?.considered.length && <div style={{ fontSize: 12, marginBottom: 5, opacity: 0.75 }}>
        לא יחד עם: {clashes.considered.map(courseName).join(", ")} (בשיקול)
      </div>}
      {(considering || clashing) && <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5, fontSize: 13 }}>
        <span><i className="fa-solid fa-scale-balanced" aria-hidden="true" /> {considering ? "בשיקול" : "עוד לא החלטתם?"}</span>
        <Button size="compact-xs" variant="default" onClick={() => mark(!considering)}>{considering ? "סימון כבטוח" : "סימון בשיקול"}</Button>
      </div>}
      {!hasHours && <div style={{ fontSize: 12, marginBottom: 5 }}>ללא שעות במערכת</div>}
      {!compactView && (
        <div style={{ textAlign: "center", marginBottom: 10 }}>
          {count !== 0 && (
            <Tooltip label="הממוצע מחושב מ-TAU Refactor">
              <Badge
                variant="default"
                leftSection={<i className="fa-solid fa-chart-line" />}
              >
                ממוצע עבר: {(sum / count).toFixed(2)}
              </Badge>
            </Tooltip>
          )}
          {prerequisitesIssue !== undefined && (
            <Tooltip
              label={
                "לפי הקורסים שרשומים בסמסטרים קודמים, חסר " + prerequisitesIssue
              }
            >
              <Badge
                mr={5}
                color="yellow"
                leftSection={<i className="fa-solid fa-exclamation-circle" />}
              >
                חסרות דרישות קדם
              </Badge>
            </Tooltip>
          )}
        </div>
      )}
      {[...courseInfo[course.id]?.groups.values() ?? []].map((group, groupIndex) => (
        <div
          key={group.group}
          style={{ display: "flex", alignItems: "center" }}
        >
          <Checkbox
            ref={groupIndex === 0 ? groupRef : undefined}
            aria-label={`קבוצה ${group.group}${annualGroups.includes(group.group!) ? " — שנתית, מסונכרנת בין סמסטר א׳ וב׳" : ""}`}
            styles={{ input: { cursor: "pointer" } }}
            ml={10}
            checked={course.groups?.includes(group.group) ?? false}
            onChange={(event) => {
              const checked = event.currentTarget.checked
              setDibIt(current => ({ ...current, courses: { ...current.courses,
                [semester]: (current.courses?.[semester] ?? []).map(item => item.id === course.id ? { ...item,
                  groups: checked ? [...new Set([...item.groups ?? [], group.group])] : item.groups?.filter(id => id !== group.group) ?? [],
                } : item),
              } }))
            }}
          />
          {group.status === "ready" ? <span>{group.group} ({group.data.lessons?.[0]?.type ?? ""}): {group.data.lecturer}</span>
            : <span role="status">{group.group}: נתונים סותרים במקור — לא ניתן להציג שיעורים</span>}
          {clashes?.groups[group.group] && <span className={course.groups?.includes(group.group) ? "group-clash chosen" : "group-clash"}>
            חופף ל{clashes.groups[group.group]!.map(courseName).join(", ")}
          </span>}
          {annualGroups.includes(group.group!) && (
            <Tooltip label="קבוצה שנתית — הבחירה מסונכרנת בין סמסטר א׳ וב׳ באותה מערכת שעות">
              <Badge size="sm" ms={6}>שנתי</Badge>
            </Tooltip>
          )}
        </div>
      ))}
      {!!courseInfo[course.id]?.unidentifiedGroups.length && <p role="status">במקור מופיעות קבוצות ללא מספר; לא ניתן לבחור אותן.</p>}
      {compactView || (
        <>
          <div dir="ltr">
            <ColorInput
              mt="xs"
              size="md"
              value={courseColor}
              onChange={(color) => {
                setDibIt(current => ({ ...current, courses: { ...current.courses,
                  [semester]: (current.courses?.[semester] ?? []).map(item => item.id === course.id
                    ? { ...item, color: color === "" ? getDefaultColor(item) : color } : item),
                } }))
              }}
            />
          </div>
          {course.id.length >= 8 && (
            <>
              <Button.Group mt="xs">
                <Button
                  component="a"
                  href={`https://arazim-project.com/tau-refactor/?course=${course.id}`}
                  target="_blank"
                  size="xs"
                  variant="default"
                  fullWidth
                  leftSection={<i className="fa-solid fa-chart-column" />}
                >
                  ציוני עבר
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  fullWidth
                  leftSection={<i className="fa-solid fa-line-chart" />}
                  type="submit"
                  form={"bidding-stats-" + course.id}
                >
                  בידינג
                </Button>
                <Button
                  size="xs"
                  variant="default"
                  fullWidth
                  leftSection={<i className="fa-solid fa-search" />}
                  type="submit"
                  form={"ims-search-" + course.id}
                >
                  תוצאות חיפוש
                </Button>
              </Button.Group>
              <Button
                fullWidth
                size="xs"
                variant="default"
                mt={5}
                leftSection={<i className="fa-solid fa-file-lines" />}
                component="a"
                href={`https://arazim-project.com/tau-search/?courseNumber=${course.id}&year=&showOnlyWithExams=true&compactView=true&edit=false`}
                target="_blank"
              >
                מבחני עבר (קישורים ל-Moodle)
              </Button>
            </>
          )}

          <form
            action="https://www.ims.tau.ac.il/tal/kr/Search_L.aspx"
            method="POST"
            id={"ims-search-" + course.id}
            target="_blank"
          >
            <input type="hidden" name="txtKurs" value={course.id} />
            <input type="hidden" name="lstYear" value={imsYear} />
          </form>
          <form
            action="https://www.ims.tau.ac.il/Bidd/Stats/Stats_L.aspx"
            method="POST"
            id={"bidding-stats-" + course.id}
            target="_blank"
          >
            <input type="hidden" name="lstFacBidd" value="0300" />
            <input type="hidden" name="lstShana" value="" />
            <input
              type="hidden"
              name="sem"
              value={SEMESTERS_TO_NUMBER[semester.charAt(4)] ?? ""}
            />
            <input type="hidden" name="txtKurs" value={course.id} />
          </form>
        </>
      )}
    </div>
  )
}

export default CourseCard
