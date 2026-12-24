import { stringArraySchema } from "./schemas"
import { Autocomplete, Button, Loader, MantineProvider, Select } from "@mantine/core"
import { useColorScheme } from "@mantine/hooks"
import { ModalsProvider } from "@mantine/modals"
import { Notifications, notifications } from "@mantine/notifications"
import { useEffect, useRef, useState } from "react"
import CourseInfoContext from "./CourseInfoContext"
import { CourseFocusProvider } from "./CourseFocusContext"
import Exams from "./components/Exams"
import ExportModal from "./components/ExportModal"
import Footer from "./components/Footer"
import Guide from "./components/Guide"
import Header from "./components/Header"
import Practice from "./components/Practice"
import Schedule from "./components/Schedule"
import Settings from "./components/Settings"
import Sidebar from "./components/Sidebar"
import StudyPlan from "./components/StudyPlan"
import { useLocalStorage } from "./hooks"
import { visibleTabs } from "./tabs"
import { useDibIt } from "./models"
import { sumHours } from "./utilities"
import { filterSearchOptions } from "./search"
import { useCatalog } from "./useCatalog"
import { consideredCourses, sureCourses } from "./considering"
import { selectedCatalogConflicts } from "./catalog"

const App = () => {
  const colorScheme = useColorScheme()
  const [dibIt, setDibIt] = useDibIt()
  const [hiddenTabs, setHiddenTabs] = useLocalStorage({
    key: "Hidden Tabs", schema: stringArraySchema,
    defaultValue: [],
  })
  const { courses, ready: catalogReady, failed: loadError, retry: retryCatalog, attempt: retry } = useCatalog(dibIt.semester, dibIt.customCourses, true, dibIt.activePlanId)

  const semesterCourses = dibIt.courses?.[dibIt.semester ?? ""] ?? []
  const conflicts = selectedCatalogConflicts(semesterCourses, courses)
  const hoursOf = (list: typeof semesterCourses) => sumHours(courses, { ...dibIt, courses: { [dibIt.semester ?? ""]: list } })
  const hours = hoursOf(sureCourses(semesterCourses))
  const consideredHours = hoursOf(consideredCourses(semesterCourses))

  const shownTabs = visibleTabs(hiddenTabs)
  const tab = shownTabs.find(({ id }) => id === dibIt.tab)?.id ?? shownTabs[0]!.id
  const exportTarget = useRef<HTMLDivElement>(null)
  const [exportContext, setExportContext] = useState<string | null>(null)
  const viewContext = JSON.stringify([dibIt.activePlanId, dibIt.semester, tab, catalogReady, retry])

  useEffect(() => {
    const failed = (event: Event) => notifications.show({
      id: "workspace-save-error", title: "השינוי לא נשמר", color: "red", autoClose: false,
      message: (event as CustomEvent<string>).detail,
    })
    window.addEventListener("workspace-save-error", failed)
    return () => window.removeEventListener("workspace-save-error", failed)
  }, [])

  useEffect(() => setExportContext(null), [viewContext])

  return (
    <MantineProvider
      forceColorScheme={colorScheme}
      theme={{
        primaryColor: "cyan",
        components: {
          Select: Select.extend({ defaultProps: { filter: filterSearchOptions } }),
          Autocomplete: Autocomplete.extend({ defaultProps: { filter: filterSearchOptions } }),
        },
        fontFamily:
          'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Oxygen, Ubuntu, Cantarell, "Open Sans", "Helvetica Neue", sans-serif',
      }}
    >
      <CourseInfoContext.Provider value={courses}>
        <ModalsProvider>
          <Notifications zIndex={100001} />
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              height: "100%",
              width: "100%",
              alignItems: "center",
            }}
          >
            <Header />
            <CourseFocusProvider scope={`${dibIt.activePlanId}:${dibIt.semester}:${tab}`}
              courseIds={(dibIt.courses?.[dibIt.semester ?? ""] ?? []).map(course => course.id)}>
            <div
                id="main"
                style={{
                  flexGrow: 1,
                  overflowY: "auto",
                  display: "flex",
                  width: "calc(100% - 20px)",
                }}
              >
                <Sidebar key={`${dibIt.activePlanId}:${dibIt.semester}:${retry}`} catalogReady={catalogReady}
                  onExport={() => setExportContext(viewContext)} />
                <div id="content">
                  <div
                    className="adaptive-flex"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      marginBottom: 5,
                    }}
                  >
                    <Button.Group
                      style={{ maxWidth: "100%", overflow: "auto" }}
                    >
                      {shownTabs.map(({ id, label, icon }) => (
                        <Button
                          key={id}
                          flex="none"
                          className="dont-print"
                          size="md"
                          variant={tab === id ? "light" : "subtle"}
                          leftSection={<i className={`fa-solid fa-${icon}`} aria-hidden="true" />}
                          onClick={() => setDibIt(current => ({ ...current, tab: id }))}
                        >
                          {label}
                        </Button>
                      ))}
                    </Button.Group>
                    <div style={{ flexGrow: 1 }} />
                    <div style={{ flex: "none", lineHeight: 1.2 }}>
                      <p style={{ fontSize: 22 }}>שעות: {catalogReady ? hours : "—"}{catalogReady && conflicts.length > 0 && " (חלקי)"}</p>
                      {catalogReady && consideredHours > 0 && <p style={{ fontSize: 13 }}>ועוד {consideredHours} בשיקול</p>}
                    </div>
                  </div>
                  {!catalogReady ? (
                    <div role={loadError ? "alert" : "status"} style={{ padding: 20 }}>
                      <p>{loadError ? "לא ניתן לטעון את נתוני הסמסטר. המערכות שלכם נשמרו במכשיר." : "טוען את הקורסים של הסמסטר..."}</p>
                      {loadError ? <Button mt="sm" onClick={retryCatalog}>ניסיון נוסף</Button> : <Loader mt="sm" />}
                    </div>
                  ) : <div id="export-content" key={dibIt.activePlanId} ref={tab === "schedule" ? undefined : exportTarget}>
                    {tab === "schedule" && <Schedule exportRef={exportTarget} />}
                    {tab === "exams" && <Exams key={dibIt.semester} />}
                    {tab === "study-plan" && <StudyPlan />}
                    {tab === "settings" && (
                      <Settings hiddenTabs={hiddenTabs} onHiddenTabsChange={setHiddenTabs} />
                    )}
                    {tab === "guide" && <Guide />}
                    {tab === "practice" && <Practice />}
                  </div>}
                </div>
            </div>
            </CourseFocusProvider>

            <Footer />
          </div>
          {catalogReady && exportContext === viewContext && <ExportModal
            semester={dibIt.semester ?? ""} target={exportTarget} timetable={tab === "schedule"}
            onClose={() => setExportContext(null)} />}
        </ModalsProvider>
      </CourseInfoContext.Provider>
    </MantineProvider>
  )
}

export default App
