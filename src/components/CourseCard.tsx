import { useEffect, useRef, useState, type MouseEvent } from "react"
import { useCourseFocus } from "../CourseFocusContext"
import { dataUrls } from "../dataUrls"
import { allTimeCoursesSchema, gradesSchema } from "../schemas"
import { allCourses, changeCourse, isConsidered, moveCourse, removeCourse, setConsidered } from "../considering"
import type { CourseClashes } from "../scheduleClashes"
import ClashNotes from "./ClashNotes"
import { ActionIcon, Alert, Loader, Badge, Button, Checkbox, ColorInput, Tooltip } from "@mantine/core"
import { useCourseInfo } from "../CourseInfoContext"
import { useURLValue } from "../hooks"
import { useDibIt } from "../models"
import { annualGroupIds } from "../annualCourses"
import { selectedGroups } from "../catalog"
import {
  checkPrerequisites,
  getColor,
  getDefaultColor,
  getMarkColor,
  getPastAndPresentCourses,
  SEMESTERS_TO_NUMBER,
  sumHours,
} from "../utilities"

export interface CourseCardProps {
  id: string
  semester: string
  compactView: boolean
  clashes: CourseClashes | undefined
  courseName: (id: string) => string
}

const NO_GROUPS = "עוד לא נבחרו קבוצות"

const CourseCard = ({ id, semester, compactView, clashes, courseName }: CourseCardProps) => {
  const [allTimeCourseInfo, loadingCourses, courseLoad] = useURLValue(
    dataUrls.courses, allTimeCoursesSchema
  )
  const [gradeInfo, loadingGrades, gradeLoad] = useURLValue(
    dataUrls.grades, gradesSchema
  )
  const [dibIt, setDibIt] = useDibIt()
  const course = allCourses(dibIt, semester).find(course => course.id === id)

  const courseInfo = useCourseInfo()
  const [open, setOpen] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const groupRef = useRef<HTMLInputElement>(null)
  const markRef = useRef<HTMLButtonElement>(null)
  const marked = useRef<"keyboard" | "pointer">(undefined)
  const { request, complete } = useCourseFocus()
  const considering = !!course && isConsidered(course)
  const ready = !loadingCourses && !loadingGrades && !courseLoad.failed && !gradeLoad.failed
  useEffect(() => {
    if (!ready || !request || request.courseId !== course?.id || !cardRef.current) return
    // The groups of a considered course are folded away; show them first.
    if (considering && !open) return setOpen(true)
    // A later interaction (including opening a dialog) cancels the pending focus.
    if (document.activeElement === request.origin) {
      cardRef.current.scrollIntoView({ behavior: "smooth", block: "center" })
      groupRef.current?.focus({ preventScroll: true })
      if (request.highlight) cardRef.current.animate([{ scale: 1 }, { scale: 1.03 }, { scale: 1 }], { duration: 500 })
    }
    complete(request)
  }, [ready, request, course?.id, complete, open, considering])
  useEffect(() => {
    // Marking moves the card to the other group and replaces the pressed button, so continue from the new one.
    // A pointer user keeps the place in the list.
    if (marked.current) markRef.current?.focus({ preventScroll: marked.current === "pointer" })
    marked.current = undefined
  }, [considering])
  if (!course) return null
  const annualGroups = annualGroupIds(dibIt, semester, course.id)
  if (courseLoad.failed || gradeLoad.failed) return <Alert color="red" role="alert">
    לא ניתן לטעון את פרטי הקורס {course.id}.
    <Button variant="subtle" color="gray" onClick={() => { courseLoad.retry(); gradeLoad.retry() }}>ניסיון נוסף</Button>
  </Alert>
  if (loadingCourses || loadingGrades) return <div role="status" aria-label="טוען פרטי קורס"><Loader size="sm" /></div>

  const courseColor = getColor(course)
  const hasHours = sumHours(courseInfo, { semester, courses: { [semester]: [course] } }) > 0
  const group = (considering ? dibIt.considered : dibIt.courses)?.[semester] ?? []
  const position = group.indexOf(course)
  const move = (step: 1 | -1) => setDibIt(current => moveCourse(current, semester, course.id, step))
  const textColor = hasHours ? "white" : "var(--mantine-color-text)"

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

  const mark = (event: MouseEvent, value: boolean) => {
    marked.current = event.detail ? "pointer" : "keyboard"
    setDibIt(current => setConsidered(current, semester, course.id, value))
  }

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

  const groupList = <>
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
            setDibIt(current => changeCourse(current, semester, course.id, item => ({ ...item,
              groups: checked ? [...new Set([...item.groups ?? [], group.group])] : item.groups?.filter(id => id !== group.group) ?? [],
            })))
          }}
        />
        {group.status === "ready" ? <span>{group.group} ({group.data.lessons?.[0]?.type ?? ""}): {group.data.lecturer}</span>
          : <span role="status">{group.group}: נתונים סותרים במקור — לא ניתן להציג שיעורים</span>}
        {annualGroups.includes(group.group!) && (
          <Tooltip label="קבוצה שנתית — הבחירה מסונכרנת בין סמסטר א׳ וב׳ באותה מערכת שעות">
            <Badge size="sm" ms={6}>שנתי</Badge>
          </Tooltip>
        )}
      </div>
    ))}
    {!!courseInfo[course.id]?.unidentifiedGroups.length && <p role="status">במקור מופיעות קבוצות ללא מספר; לא ניתן לבחור אותן.</p>}
  </>
  const name = courseInfo[course.id]?.name ?? allTimeCourseInfo[course.id]?.name ?? "קורס לא זמין בסמסטר"
  const remove = () => setDibIt(current => removeCourse(current, semester, course.id))
  const arrows = (color: string) => <>
    {position !== 0 && <ActionIcon variant="transparent" color={color} aria-label="הזזת הקורס למעלה"
      className="fa-solid fa-chevron-up" onClick={() => move(-1)} />}
    {position !== group.length - 1 && <ActionIcon variant="transparent" color={color} aria-label="הזזת הקורס למטה"
      className="fa-solid fa-chevron-down" onClick={() => move(1)} />}
  </>

  if (considering) {
    const groups = selectedGroups(course, courseInfo[course.id])
    const missing = !groups.length ? NO_GROUPS : groups.some(({ status }) => status !== "ready") ? "נתונים סותרים במקור — חלק מהשיעורים לא מוצגים"
      : !hasHours && "ללא שעות במערכת"
    return (
      <div ref={cardRef} id={`course-${course.id}`} className="considered">
        <div className="considered-line">
          <button type="button" className="considered-name" aria-expanded={open} onClick={() => setOpen(!open)}>
            <span className="considered-dot" style={{ background: getMarkColor(course) }} />
            <span>{name}</span>
          </button>
          <Tooltip label="החלטתם? העברה לקורסים הבטוחים">
            <Button ref={markRef} size="compact-xs" variant="subtle" color="gray" flex="none" aria-label="סימון כבטוח" onClick={event => mark(event, false)}>בטוח</Button>
          </Tooltip>
          <Tooltip label="הסרת הקורס">
            <ActionIcon variant="subtle" color="gray" size="sm" aria-label="הסרת הקורס" onClick={remove}>
              <i className="fa-solid fa-trash" aria-hidden="true" style={{ fontSize: 12 }} />
            </ActionIcon>
          </Tooltip>
        </div>
        {clashes && <ClashNotes clashes={clashes} semester={semester} courseName={courseName} />}
        {!!clashes?.considered.length && <div className="clash-line">מתנגש עם {clashes.considered.map(courseName).join(", ")}</div>}
        {missing && !open && <div className="clash-line">{missing}</div>}
        {open && <div className="considered-details">
          <div className="clash-line"><span>{course.id}</span><span>{arrows("gray")}</span></div>
          {groupList}
        </div>}
      </div>
    )
  }

  return (
    <div
      ref={cardRef}
      id={`course-${course.id}`}
      key={course.id}
      className="card"
      style={{
        backgroundColor: hasHours ? courseColor : "var(--mantine-color-default)",
        boxShadow: hasHours ? `${courseColor}77 0px 5px 4px 0px` : "none",
        border: hasHours ? "2px solid transparent" : "2px dashed var(--mantine-color-dimmed)",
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
        <b>{`${name} (${course.id})`}</b>
        <div style={{ flexGrow: 1 }} />
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginInlineEnd: 10,
            fontSize: 12,
          }}
        >
          {arrows(textColor)}
        </div>
        <Tooltip label="עוד לא החלטתם? העברה לקורסי ״אולי״">
          <Button ref={markRef} size="compact-xs" variant="transparent" color={textColor} flex="none" onClick={event => mark(event, true)}>אולי?</Button>
        </Tooltip>
        <Tooltip label="הסרת הקורס">
          <ActionIcon
            variant="transparent" color={textColor} aria-label="הסרת הקורס"
            className="fa-solid fa-trash"
            style={{ cursor: "pointer" }}
            onClick={remove}
          />
        </Tooltip>
      </div>
      {!hasHours && <div style={{ fontSize: 12, marginBottom: 5 }}>{selectedGroups(course, courseInfo[course.id]).length ? "ללא שעות במערכת" : NO_GROUPS}</div>}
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
      {groupList}
      {compactView || (
        <>
          <div dir="ltr">
            <ColorInput
              mt="xs"
              size="md"
              value={courseColor}
              onChange={(color) => {
                setDibIt(current => changeCourse(current, semester, course.id, item => ({ ...item, color: color === "" ? getDefaultColor(item) : color })))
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
