import { dataUrls } from "../dataUrls"
import { booleanSchema, generalInfoSchema } from "../schemas"
import { selectedCatalogConflicts } from "../catalog"
import {
  ActionIcon,
  Alert,
  Autocomplete,
  Button,
  Menu,
  Loader,
  Select,
  Tooltip,
} from "@mantine/core"
import { modals } from "@mantine/modals"
import { notifications } from "@mantine/notifications"
import { useEffect, useMemo, useState } from "react"
import { useCourseInfo } from "../CourseInfoContext"
import { useLocalStorage, useURLValue } from "../hooks"
import { DibItCourse, updateDibIt, useWorkspace } from "../models"
import { activePlanView } from "../plans"
import { prepareSearch, searchItems } from "../search"
import { examDataWarnings } from "../exams"
import { getICS } from "../serialize"
import { consideredCourses, settledCourses, isConsidered, setConsidered } from "../considering"
import { scheduleClashes } from "../scheduleClashes"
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
  const dibIt = activePlanView(workspace)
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
  const exported = settledCourses(currentCourses)
  const omitted = consideredCourses(currentCourses).filter(course => !exported.includes(course))
  const clashes = useMemo(() => scheduleClashes(semester, courseInfo, dibIt.courses?.[semester] ?? []), [semester, courseInfo, dibIt.courses])
  // The new card is added at the end of the list, often out of sight, so its clashes are also reported here.
  const [addedId, setAddedId] = useState("")
  const added = currentCourses.find(course => course.id === addedId)
  const addedClashes = added && clashes[added.id]
  const courseName = (id: string) => courseInfo[id]?.name ?? id
  const selectedIds = new Set(currentCourses.map(course => course.id))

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
              updateDibIt(current => ({ ...current, semester: v }), workspace.activePlanId)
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

              disabled={!catalogReady || hasCatalogConflicts}
              leftSection={<i className="fa-solid fa-calendar" aria-hidden="true" />}
              onClick={async () => {
                try {
                  const ics = await getICS(semester, exported, courseInfo)
                  downloadFile(
                    "calendar.ics",
                    "data:text/calendar;charset=utf-8," +
                      encodeURIComponent(ics)
                  )
                  const warnings = examDataWarnings(exported, courseInfo)
                  notifications.show({
                    title: warnings.length ? "הייצוא הושלם עם נתוני בחינות חלקיים או לא עדכניים" : "הייצוא הושלם בהצלחה",
                    message:
                      [...warnings, ...omitted.length ? [`הקורסים בשיקול לא נכללו: ${omitted.map(course => courseName(course.id)).join(", ")}.`] : [], "כעת עליכם לבצע ייבוא לקובץ ה-ICS שהורד. לחצו כאן כדי לפתוח את חלון הייבוא של Google Calendar."].join(" "),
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
            setAddedId(courseId)
            updateDibIt(current => {
              const courses = current.courses?.[semester] ?? []
              return courses.some(course => course.id === courseId) ? current : {
                ...current, courses: { ...current.courses, [semester]: [...courses, { id: courseId }] },
              }
            }, workspace.activePlanId, semester)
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

      {added && addedClashes && (addedClashes.hours || addedClashes.examPairs.length > 0) && <Alert role="alert" variant="default" p="xs" mb={10} style={{ flex: "none" }}
        title={`${courseName(added.id)} נוסף למערכת`} withCloseButton closeButtonLabel="סגירה" onClose={() => setAddedId("")}>
        <ClashNotes clashes={addedClashes} courseName={courseName} />
        <Button.Group mt={8}>
          {!isConsidered(added) && <Button size="compact-sm" variant="default" onClick={() => {
            setAddedId("")
            updateDibIt(current => setConsidered(current, semester, added.id, true), workspace.activePlanId, semester)
          }}>סימון בשיקול</Button>}
          <Button size="compact-sm" variant="default" onClick={() => {
            setAddedId("")
            updateDibIt(current => ({ ...current, courses: { ...current.courses,
              [semester]: (current.courses?.[semester] ?? []).filter(course => course.id !== added.id) } }), workspace.activePlanId, semester)
          }}>ביטול ההוספה</Button>
        </Button.Group>
      </Alert>}

      <div id="course-list" aria-busy={!catalogReady}>
      {catalogReady && currentCourses.map((course, index) => (
        <CourseCard
          key={course.id}
          index={index}
          semester={semester}
          compactView={compactView}
          clashes={clashes[course.id]}
        />
      ))}
      </div>
    </div>
  )
}

export default Sidebar
