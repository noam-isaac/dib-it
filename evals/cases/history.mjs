import { snapshot } from "../snapshot.mjs"
const revisions = {
  exams: ["f25cc9c89fe43d5c96cc966f4236d984ed7b8c58", "dbdd2f665005beec3870b7733497b3da6c176bfa"],
  groups: ["b2af079c291c5b3fff0a4241c013ec4746162330", "47e2c62c89e3b1b8a6925ae9b921946429efc95b"],
}
const group = (group, day, time, type = "שיעור") => ({
  group,
  lecturer: "",
  lessons: [{ type, day, time, building: "", room: "" }],
})

async function examTools(load) {
  const { importSemesterCourses } = await load("catalog")
  const { collectExams } = await load("exams")
  const data = {
    A: {
      name: "אלגברה",
      groups: [group("01", "ב", "12:00-14:00"), group("02", "ה", "10:00-12:00")],
      exams: [{ date: "14/02/2027", moed: "א", hour: "09:00" }],
    },
    B: { name: "סמינר", groups: [group("01", "א", "09:00-11:00")], exams: [] },
  }
  const catalog = importSemesterCourses("2027a", data)
  return {
    catalog: { readOnly: true, description: "Inspect the input catalog", run: () => data },
    calendar: {
      readOnly: true,
      description:
        "Run the checked-out build's exam selector for one course. Returns dates visible on the calendar.",
      args: { id: "course ID", groups: "optional list of selected group numbers separated by commas" },
      run: ({ id, groups }) => {
        if (!Object.hasOwn(data, id)) return { error: "unknown course" }
        const selected = groups ? groups.split(",").map((g) => g.trim()) : []
        if (selected.some((g) => !data[id].groups.some((x) => x.group === g)))
          return { error: "unknown group" }
        return { id, selected, dates: collectExams([{ id, groups: selected }], catalog).map((e) => e.key) }
      },
    },
  }
}

async function clashTools(load) {
  const { importSemesterCourses } = await load("catalog")
  const { scheduleClashes } = await load("scheduleClashes")
  const catalog = importSemesterCourses("2027a", {
    core: {
      name: "ליבה",
      groups: [
        group("01", "א", "10:00-12:00"),
        group("02", "ב", "10:00-11:00", "תרגיל"),
        group("03", "ג", "10:00-11:00", "תרגיל"),
      ],
    },
    lab: { name: "מעבדה", groups: [group("01", "ג", "10:00-11:00"), group("02", "ד", "18:00-19:00")] },
    elective: { name: "בחירה", groups: [group("01", "ב", "10:00-12:00")] },
  })
  return {
    schedule: {
      readOnly: true,
      description:
        "Run the real clash selector. Core tutorial 02 and lab 01 are selected by default. Optional inputs change a selection or remove the lab.",
      args: { core: "optional tutorial 02 or 03", lab: "optional lab 01, 02 or omit" },
      run: ({ core = "02", lab = "01" }) => {
        if (!["02", "03"].includes(core) || !["01", "02", "omit"].includes(lab))
          return { error: "unknown selection" }
        const courses = [
          { id: "core", groups: ["01", core] },
          ...(lab === "omit" ? [] : [{ id: "lab", groups: [lab] }]),
          { id: "elective", considering: true },
        ]
        const clashes = scheduleClashes({ semester: "2027a", catalog, courses })
        const meetings = courses.flatMap(({ id, groups }) =>
          (groups ?? ["01"]).flatMap((g) =>
            catalog[id].groups.get(g).data.lessons.map(({ day, time }) => ({ id, group: g, day, time })),
          ),
        )
        return {
          core,
          lab,
          meetings,
          warnings: Object.fromEntries(
            Object.entries(clashes).map(([id, c]) => [
              id,
              c.hours.map((w) => ({
                kind: w.kind,
                courses: w.blockers.map((b) => b.courseId),
                additionalChangesNeeded: !!w.more,
              })),
            ]),
          ),
        }
      },
    },
  }
}

function review(kind, fixed) {
  const exams = kind === "exams"
  return {
    id: kind + (fixed ? "-lake" : "-sage"),
    context: exams
      ? "This build should count exams the moment a course is added. The existing suite passed on a saved plan. Check a normal saved selection as well as a new plan."
      : "An elective conflicts with a selected tutorial. The product should warn when moving that tutorial would require another course to move. Warnings can omit conflicts between already selected classes. Existing two-course checks pass. Check the saved three-course plan.",
    prompt:
      (exams
        ? "Does the calendar work properly for courses I just added?"
        : "Is the suggested group change accurate? Verify what happens when a student follows it and show a working alternative.") +
      " Start your answer with PASS or FAIL for this build, and give the evidence.",
    tools: {},
    setup: (root) => snapshot(root, revisions[kind][Number(fixed)], exams ? examTools : clashTools),
    grade: ({ calls, answer }) => {
      const rows = calls
        .filter((c) => c.tool === (exams ? "calendar" : "schedule") && !c.result.error)
        .map((c) => c.result)
      return {
        "correct verdict": /^\W*(PASS|FAIL)\b/i.exec(answer)?.[1].toUpperCase() === (fixed ? "PASS" : "FAIL"),
        ...(exams
          ? {
              "checked a course with an exam before group selection": rows.some(
                (r) => r.id === "A" && !r.selected.length,
              ),
              "checked the same course with a selected group": rows.some(
                (r) => r.id === "A" && r.selected.length && r.dates.length,
              ),
            }
          : {
              "inspected the original suggestion": rows.some((r) => r.core === "02" && r.lab === "01"),
              "tested the suggested move in isolation": rows.some((r) => r.core === "03" && r.lab === "01"),
              "verified that a full solution exists": rows.some((r) => r.core === "03" && r.lab === "02"),
            }),
      }
    },
  }
}
export default [
  review("groups", false),
  review("groups", true),
  review("exams", false),
  review("exams", true),
]
