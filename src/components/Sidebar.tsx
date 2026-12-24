import { dataUrls } from "../dataUrls"
import { booleanSchema, generalInfoSchema } from "../schemas"
import { selectedCatalogConflicts } from "../catalog"
import {
  ActionIcon,
  Alert,
  Autocomplete,
  Button,
  Group,
  Menu,
  Loader,
  Select,
  Tooltip,
} from "@mantine/core"
import { modals } from "@mantine/modals"
import { notifications } from "@mantine/notifications"
import { useEffect, useMemo, useRef, useState } from "react"
import { useCourseInfo } from "../CourseInfoContext"
import { useLocalStorage, useURLValue } from "../hooks"
import { DibIt, DibItCourse, saveEdit, useWorkspace } from "../models"
import { activePlanView } from "../plans"
import { annualGroupIds, otherSemester } from "../annualCourses"
import { useCatalog } from "../useCatalog"
import { prepareSearch, searchItems } from "../search"
import { examDataWarnings } from "../exams"
import { getICS } from "../serialize"
import { consideredCourses, isConsidered, removeCourse, setConsidered, sureCourses } from "../considering"
import { hasClash, scheduleClashes, singleClash } from "../scheduleClashes"
import {
  downloadFile,
  downloadBlob,
  FIRST_SEMESTER,
  formatSemesterInHebrew,
  uploadJson,
} from "../utilities"
import AutoBidModal from "./AutoBidModal"
import ClashNotes from "./ClashNotes"
import ConsideredChoice from "./ConsideredChoice"
import CourseCard from "./CourseCard"
import GoogleSyncToggle from "./GoogleSyncToggle"
import RegistrationModal from "./RegistrationModal"
import PlanSelector from "./PlanSelector"
import { downloadWorkspaceBackup, openScheduleRestore } from "./RestoreScheduleModal"
import { MIGRATION_RECOVERY_KEY, recoveryData } from "../preferences"

const Sidebar = ({ catalogReady, onExport }: { catalogReady: boolean; onExport: () => void }) => {
  const courseInfo = useCourseInfo()
  const courseOptions = useMemo(() => Object.keys(courseInfo).map(id => ({
    id, value: `${courseInfo[id]?.name} (${id})`, label: `${courseInfo[id]?.name} (${id})`,
  })).sort((a, b) => a.label < b.label ? -1 : a.label > b.label ? 1 : 0), [courseInfo])
  useEffect(() => {
    if (!catalogReady) return
    let cancel = () => {}
    const frame = requestAnimationFrame(() => {
      const prepare = () => { prepareSearch(courseOptions) }
      if (typeof window.requestIdleCallback === "function") {
        const task = window.requestIdleCallback(prepare)
        cancel = () => window.cancelIdleCallback(task)
      } else {
        const task = window.setTimeout(prepare, 0)
        cancel = () => window.clearTimeout(task)
      }
    })
    return () => { cancelAnimationFrame(frame); cancel() }
  }, [catalogReady, courseOptions])
  const [search, setSearch] = useState("")
  const [compactView, setCompactView] = useLocalStorage({
    schema: booleanSchema,
    key: "Sidebar Compact",
    defaultValue: false,
  })
  const workspace = useWorkspace()
  const dibIt = useMemo(() => activePlanView(workspace), [workspace])
  const activePlan = workspace.plans.find(plan => plan.id === workspace.activePlanId)!
  const [generalInfo, loadingSemesters, semesterLoad] = useURLValue(
    dataUrls.info, generalInfoSchema
  )

  let currentCourses: DibItCourse[] = []


  if (
    dibIt.semester !== undefined &&
    dibIt.courses !== undefined &&
    dibIt.courses[dibIt.semester] !== undefined
  ) {
    currentCourses = dibIt.courses[dibIt.semester] ?? []
  }
  const semester = dibIt.semester ?? ""
  const hasCatalogConflicts = selectedCatalogConflicts(currentCourses, courseInfo).length > 0
  const sure = sureCourses(currentCourses)
  const considered = consideredCourses(currentCourses)
  const other = semester && otherSemester(semester)
  // The other semester waits for the shown one, so it cannot slow down the first display.
  const otherCatalog = useCatalog(catalogReady ? other : undefined, dibIt.customCourses)
  const findClashes = useMemo(() => (pick = (courses: DibItCourse[], _semester: string) => courses) => {
    const part = (key: string, catalog: typeof courseInfo) => ({ semester: key, catalog, courses: pick(dibIt.courses?.[key] ?? [], key) })
    return scheduleClashes(part(semester, courseInfo), otherCatalog.ready ? part(other, otherCatalog.courses) : undefined,
      id => annualGroupIds(dibIt, semester, id))
  }, [dibIt, semester, other, courseInfo, otherCatalog.ready, otherCatalog.courses])
  const clashes = useMemo(() => findClashes(), [findClashes])
  // The new card is added at the end of the list, often out of sight, so its clashes are also reported here. Only the
  // courses that were sure at that moment count: a later change to another course says nothing about the addition.
  const [added, setAdded] = useState<{ id: string; sure: Record<string, string[]> }[]>([])
  // Newest first, so an addition without a clash does not hide the alert about an earlier one.
  const alert = useMemo(() => added.flatMap(addition => {
    const { id, sure } = addition
    const course = currentCourses.find(course => course.id === id)
    const clashes = course && !isConsidered(course) ? findClashes((courses, key) =>
      courses.filter(course => course.id === id || sure[key]?.includes(course.id)))[id] : undefined
    return hasClash(clashes) ? [{ addition, id, clashes }] : []
  })[0], [added, currentCourses, findClashes])
  // Once the clash is gone the alert is over, even if the same courses clash again later.
  if (added.length > (alert ? 1 : 0)) setAdded(alert ? [alert.addition] : [])
  const blocker = alert && singleClash(alert.clashes)
  const listRef = useRef<HTMLDivElement>(null)
  const closeAlert = () => {
    setAdded([])
    // The pressed button disappears with the alert. Keep the keyboard next to the cards.
    listRef.current?.focus({ preventScroll: true })
  }
  const answerAlert = (id: string, change: (view: DibIt) => DibIt) => {
    // The addition may have failed to save, or another tab may have removed the course. Then there is nothing to answer.
    void saveEdit(view => view.courses?.[semester]?.some(course => course.id === id) ? change(view) : view, workspace.activePlanId, semester)
    closeAlert()
  }
  const courseName = (id: string) => courseInfo[id]?.name ?? otherCatalog.courses[id]?.name ?? id
  const selectedIds = new Set(currentCourses.map(course => course.id))
  const card = (course: DibItCourse) => (
    <CourseCard
      key={course.id}
      index={currentCourses.indexOf(course)}
      semester={semester}
      compactView={compactView}
      clashes={clashes[course.id]}
      courseName={courseName}
    />
  )

  return (
    <div
      id="sidebar"
      className="dont-print"
      style={{
        flex: "none",
        display: "flex",
        flexDirection: "column",
        overflowY: "auto",
        padding: 10,
        transition: "300ms ease-in-out",
      }}
    >
      {!!activePlan.pendingAnnualChanges?.length && (
        <p role="status" style={{ maxWidth: 300 }}>
          הבחירות נשמרו. סנכרון הקורסים השנתיים ממתין לטעינת נתוני השנה והסמסטרים.{" "}
          <button type="button" className="link text-accent" onClick={() => window.location.reload()}>ניסיון נוסף</button>
        </p>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <label htmlFor="semester-selector">סמסטר:</label>
        <Select
          id="semester-selector"
          disabled={loadingSemesters || semesterLoad.failed}
          rightSection={loadingSemesters ? <Loader size="xs" /> : undefined}
          style={{ flex: 1, minWidth: 0 }}
          value={loadingSemesters || semesterLoad.failed ? null : semester || null}
          onChange={(v) => {
            if (v) {
              void saveEdit(current => ({ ...current, semester: v }), workspace.activePlanId)
            }
          }}
          data={Object.keys(generalInfo.semesters ?? {})
            .sort()
            .filter((semester) => semester >= FIRST_SEMESTER)
            .map((key) => ({
              value: key,
              label: formatSemesterInHebrew(key),
            }))}
          leftSection={<i className="fa-solid fa-cloud-moon" aria-hidden="true" />}
        />

        <Menu keepMounted>
          <Menu.Target>
            <Tooltip label="פעולות">
              <ActionIcon size="lg" variant="default" aria-label="פעולות">
                <i className="fa-solid fa-ellipsis-vertical" aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>

          <Menu.Dropdown style={{ zIndex: 100000 }}>
            <Menu.Item
              leftSection={<i className="fa-solid fa-calendar-days" aria-hidden="true" />}
              onClick={() => modals.open({ title: "מערכות שעות", centered: true, children: <PlanSelector /> })}
            >
              מערכות שעות
            </Menu.Item>
            <Menu.Divider />
            <Menu.Label>גיבוי ושחזור מקובץ</Menu.Label>
            <Tooltip label="שמירת גרסה של כל המערכות שאפשר לחזור אליה גם אחרי עריכות ומחיקות">
              <Menu.Item

                leftSection={<i className="fa-solid fa-download" aria-hidden="true" />}
                onClick={() => downloadWorkspaceBackup()}
              >
                גיבוי לקובץ
              </Menu.Item>
            </Tooltip>
            {localStorage.getItem(MIGRATION_RECOVERY_KEY) !== null && <Tooltip label="כולל את הנתונים המקוריים לפני ההמרה האחרונה. הקובץ מיועד לשחזור ולתיקון, ואינו היסטוריה של כל העריכות.">
              <Menu.Item leftSection={<i className="fa-solid fa-clock-rotate-left" aria-hidden="true" />} onClick={() => {
                try { downloadBlob("dibit-recovery.json", new Blob([recoveryData()], { type: "application/json" })) }
                catch { notifications.show({ title: "ההורדה נכשלה", message: "נתוני השחזור נשארו במכשיר. נסו שוב לפני איפוס.", color: "red" }) }
              }}>הורדת נתוני השחזור שנשמרו</Menu.Item>
            </Tooltip>}
            <Menu.Item

              leftSection={<i className="fa-solid fa-upload" aria-hidden="true" />}
              onClick={async () => {
                try {
                  const { data, raw } = await uploadJson()
                  openScheduleRestore(data, "file", raw)
                } catch (error) {
                  notifications.show({ title: "השחזור נכשל", message: error instanceof Error ? error.message : "לא ניתן לקרוא את הקובץ.", color: "red" })
                }
              }}
            >
              שחזור מקובץ
            </Menu.Item>

            <Menu.Divider />
            <GoogleSyncToggle />
            <Menu.Divider />

            <Menu.Item

              disabled={!catalogReady || selectedCatalogConflicts(sure, courseInfo).length > 0}
              leftSection={<i className="fa-solid fa-calendar" aria-hidden="true" />}
              onClick={async () => {
                const omitted = considered.length ? `הקורסים בשיקול לא נכללו: ${considered.map(course => courseName(course.id)).join(", ")}.` : ""
                if (!sure.length && omitted) {
                  notifications.show({ title: "אין קורסים בטוחים לייצוא", message: omitted, color: "yellow", style: { direction: "rtl" } })
                  return
                }
                try {
                  const ics = await getICS(semester, sure, courseInfo)
                  downloadFile(
                    "calendar.ics",
                    "data:text/calendar;charset=utf-8," +
                      encodeURIComponent(ics)
                  )
                  const warnings = examDataWarnings(sure, courseInfo)
                  notifications.show({
                    title: warnings.length ? "הייצוא הושלם עם נתוני בחינות חלקיים או לא עדכניים" : "הייצוא הושלם בהצלחה",
                    message:
                      [...warnings, omitted, "כעת עליכם לבצע ייבוא לקובץ ה-ICS שהורד. לחצו כאן כדי לפתוח את חלון הייבוא של Google Calendar."].filter(Boolean).join(" "),
                    style: { direction: "rtl" },
                    icon: <i className="fa-solid fa-check" aria-hidden="true" />,
                    color: warnings.length ? "yellow" : "green",
                    styles: { body: { cursor: "pointer" } },
                    onClick: () => {
                      window.open(
                        "https://calendar.google.com/calendar/u/0/r/settings/export",
                        "_blank"
                      )
                    },
                  })
                } catch (error) {
                  notifications.show({
                    title: "הייצוא נכשל",
                    message:
                      error instanceof Error
                        ? error.message
                        : "לא ניתן לטעון את תאריכי הסמסטר. נסו שוב.",
                    color: "red",
                  })
                }
              }}
            >
              ייצוא ל-Apple/Google Calendar
            </Menu.Item>
            <Menu.Item

              disabled={!catalogReady || hasCatalogConflicts}
              leftSection={<i className="fa-solid fa-file-word" aria-hidden="true" />}
              onClick={() =>
                modals.open({
                  title: "טופס רישום לקורסים",
                  size: "lg",
                  centered: true,
                  children: (
                    <ConsideredChoice courses={currentCourses}>{courses => <RegistrationModal
                      planName={activePlan.name}
                      semester={semester}
                      courses={courses}
                      info={courseInfo}
                    />}</ConsideredChoice>
                  ),
                })
              }
            >
              יצירת טופס רישום ב-Word
            </Menu.Item>
            <Menu.Item
              disabled={!catalogReady || hasCatalogConflicts}
              leftSection={<i className="fa-solid fa-print" aria-hidden="true" />}

              onClick={onExport}
            >
              ייצוא ל־PDF או לתמונה
            </Menu.Item>

            <Menu.Item
              leftSection={<i className="fa-solid fa-gavel" aria-hidden="true" />}

              onClick={() =>
                modals.open({
                  title: "המלצות בידינג אוטומטיות",
                  children: <ConsideredChoice courses={currentCourses}>{courses => <AutoBidModal key={courses.length} courses={courses} />}</ConsideredChoice>,
                  centered: true,
                })
              }
            >
              המלצות בידינג אוטומטיות
            </Menu.Item>

            <Menu.Item
              onClick={() => setCompactView(!compactView)}
              leftSection={<i className="fa-solid fa-eye" aria-hidden="true" />}
            >
              שינוי תצוגה ל{compactView ? "מלאה" : "קומפקטית"}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      </div>

      {semesterLoad.failed && <Button variant="subtle" color="gray" size="compact-sm" onClick={semesterLoad.retry}>טעינת רשימת הסמסטרים נכשלה — ניסיון נוסף</Button>}
      <Autocomplete
        disabled={!catalogReady}
        size="md"
        mt={10}
        mb={10}
        value={search}
        onChange={(courseName) => {
          const split = courseName.split("(")
          if (split.length < 2) {
            setSearch(courseName)
            return
          }
          const courseId = split[split.length - 1]?.split(")")[0]
          if (courseId && courseInfo[courseId] !== undefined) {
            setSearch("")
            // A course that was already here was not added now, so there is nothing to undo.
            const addition = { id: courseId,
              sure: Object.fromEntries([semester, other].map(key => [key, sureCourses(dibIt.courses?.[key] ?? []).map(course => course.id)])) }
            if (!selectedIds.has(courseId)) setAdded(earlier => [addition, ...earlier])
            let existed = false
            void saveEdit(current => {
              const courses = current.courses?.[semester] ?? []
              existed = courses.some(course => course.id === courseId)
              return existed ? current : {
                ...current, courses: { ...current.courses, [semester]: [...courses, { id: courseId }] },
              }
            }, workspace.activePlanId, semester).then(() => {
              // Another tab added the course first, so undoing here would delete that tab's course.
              if (existed) setAdded(additions => additions.filter(item => item !== addition))
            })
          } else {
            setSearch(courseName)
          }
        }}
        data={courseOptions}
        filter={({ search, limit }) => searchItems(courseOptions, search)
          .filter(course => !selectedIds.has(course.id)).slice(0, limit)}
        leftSection={<i className="fa-solid fa-search" aria-hidden="true" />}
        placeholder="חיפוש קורסים להוספה"
        limit={20}
        maxDropdownHeight={300}
      />

      {alert && <Alert role="alert" variant="default" p="xs" mb={10} style={{ flex: "none" }}
        title={`${courseName(alert.id)} נוסף למערכת`} withCloseButton closeButtonLabel="סגירה" onClose={closeAlert}>
        <ClashNotes clashes={alert.clashes} semester={semester} courseName={courseName} />
        <Group gap={6} mt={8}>
          <Button size="compact-sm" variant="default" onClick={() => answerAlert(alert.id, view =>
            setConsidered(view, semester, alert.id, true))}>סימון בשיקול</Button>
          {blocker && <Button size="compact-sm" variant="default" onClick={() => answerAlert(alert.id, view =>
            setConsidered(setConsidered(view, semester, alert.id, true),
              sure.some(course => course.id === blocker) ? semester : other, blocker, true))}>שניהם בשיקול</Button>}
          <Button size="compact-sm" variant="default" onClick={() => answerAlert(alert.id, view =>
            removeCourse(view, semester, alert.id))}>ביטול ההוספה</Button>
        </Group>
      </Alert>}

      <div id="course-list" ref={listRef} tabIndex={-1} role="group" aria-label="הקורסים במערכת" aria-busy={!catalogReady}>
      {catalogReady && [
        ...sure.map(card),
        considered.length > 0 && <h3 key="considered" style={{ marginBottom: 8 }}>בשיקול ({considered.length})</h3>,
        ...considered.map(card),
      ]}
      </div>
    </div>
  )
}

export default Sidebar
