import { importSemesterCourses } from "../src/catalog"
import { describe, expect, test } from "bun:test"
import JSZip from "jszip"
import { createCalendar } from "../src/serialize"
import { getRegistrationRows, registrationDefaults, registrationRowFitsForm } from "../src/registration"
import { createRegistrationDownload, fillRegistrationTemplate } from "../src/registrationDocument"
import manifest from "../src/assets/registration-template.json"
import { readFile } from "node:fs/promises"
import { lautmanCourses } from "../src/lautmanCourses"

const template = async () => {
  const data = await readFile(new URL("../src/assets/registration-template.doc", import.meta.url))
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
}
import { getGoogleConfig, googleCollection } from "../src/googleConfig"
import { isScheduleBackup } from "../src/scheduleBackup"
import { collectExams } from "../src/exams"

const completedDetails = (semester: string) => ({
  ...registrationDefaults(semester), studentName: "ישראל ישראלי", studentId: "012345678",
  registeringDepartment: "0123", registeringDepartmentName: "חוג בדיקה",
})

const courses = [
  { id: "01234567", groups: ["01", "02", "01", "stale"] },
  { id: "unselected" },
]
const info = {
  "01234567": {
    faculty: "פקולטה לבדיקה/חוג בדיקה",
    name: "מבוא ל-AI & לוגיקה",
    groups: [
      { group: "01", lessons: [{ day: "א", time: "09:30-11:15", type: "שיעור" }] },
      { group: "02", lessons: [{ type: "תרגיל" }] },
    ],
  },
  unselected: { name: "לא נבחר", groups: [{ group: "01" }] },
}

describe("Google and Apple Calendar", () => {
  test("distinct exam types and times survive export while true duplicates collapse", () => {
    const selected = [{ id: "01022314", groups: ["01"] }]
    const catalog = { "01022314": {
      name: "אנטומיה של גוף האדם ב'", groups: [{ group: "01" }],
      exams: [
        { moed: "א", date: "14/07/2026", hour: "09:00", type: "בחינת ביניים" },
        { moed: "א", date: "15/07/2026", hour: "09:00", type: "בחינה סופית" },
        { moed: "ב", date: "02/09/2026", hour: "09:00", type: "בחינת ביניים" },
        { moed: "ב", date: "02/09/2026", hour: "09:00", type: "בחינה סופית" },
        { moed: "ב", date: "02/09/2026", hour: "13:00", type: "בחינה סופית" },
        { moed: "ב", date: "2/9/2026", hour: "09:00", type: "בחינה סופית" },
      ],
    } }
    const calendar = createCalendar("2026b", selected, importSemesterCourses("2026b", catalog), {
      startDate: "2026-03-15", endDate: "2026-07-03",
    }).replace(/\r\n[ \t]/g, "")
    expect(collectExams(selected, importSemesterCourses("2026b", catalog))).toHaveLength(5)
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(5)
    expect(new Set(calendar.match(/^UID:.*$/gm)).size).toBe(5)
    expect(calendar).toContain("בחינת ביניים")
    expect(calendar).toContain("בחינה סופית")
    expect(calendar).toContain("שעת הבחינה: 13:00")
  })
  test("Jerusalem wall time survives DST, includes minutes and inclusive semester boundaries", () => {
    // Semester starts Wednesday; first Sunday is March 22, not three days later.
    const result = createCalendar("2026b", courses, importSemesterCourses("2026b", info), {
      startDate: "2026-03-18",
      endDate: "2026-03-29",
    })
    expect(result.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(result).toContain("DTSTART:20260322T073000Z")
    expect(result).toContain("DTEND:20260322T091500Z")
    expect(result).toContain("DTSTART:20260329T063000Z")
    expect(result).toContain("DTEND:20260329T081500Z")
    expect(result).not.toContain("TZID:")
    expect(result).not.toContain("20260405")
  })
  test("missing dates reject promptly; malformed lessons are skipped", () => {
    expect(() => createCalendar("2026b", courses, importSemesterCourses("2026b", info))).toThrow(
      "תאריכי הסמסטר",
    )
    const invalid = {
      "01234567": {
        groups: [
          {
            group: "01",
            lessons: [
              {},
              { day: "א", time: "25:00-26:00" },
              { day: "א", time: "10:00-09:00" },
            ],
          },
        ],
      },
    }
    expect(() =>
      createCalendar("2026b", courses, importSemesterCourses("2026b", invalid), {
        startDate: "2026-03-18",
        endDate: "2026-03-29",
      }),
    ).toThrow("אין שיעורים")
  })
  test("exams are all-day dates and duplicated selections export once", () => {
    const result = createCalendar(
      "2026b",
      [...courses, ...courses],
      importSemesterCourses("2026b", {
        "01234567": {
          groups: [{ group: "01" }],
          exams: [{ date: "27/03/2026", moed: "א" }],
        },
      }),
      { startDate: "2026-03-18", endDate: "2026-03-29" },
    )
    expect(result.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(result).toContain("DTSTART;VALUE=DATE:20260327")
  })
})

describe("registration Word export", () => {
  test("local Lautman entries never become registration rows or block a Word download", async () => {
    const local = Object.keys(lautmanCourses).map(id => ({ id, groups: ["01"] }))
    const catalog = { ...info, ...lautmanCourses }
    const rows = getRegistrationRows([...courses, ...local], importSemesterCourses("2027a", catalog))
    expect(rows).toEqual(getRegistrationRows(courses, importSemesterCourses("2027a", info)))
    expect(getRegistrationRows(local, importSemesterCourses("2027a", catalog))).toEqual([])
    const download = await createRegistrationDownload(completedDetails("2027a"), rows, catalog, await template())
    expect(download.filename).toEndWith(".doc")
    expect(readSlot(new Uint8Array(await download.blob.arrayBuffer()), "rows.2.name")).toBe("")
  })
  test("includes only distinct selected valid groups, preserving zeroes", () => {
    expect(
      getRegistrationRows(
        [...courses, ...courses, { id: "missing", groups: ["01"] }],
        importSemesterCourses("2027a", info),
      ),
    ).toEqual([
      { courseId: "01234567", group: "01", name: "מבוא ל-AI & לוגיקה", lessonType: "שיעור" },
      { courseId: "01234567", group: "02", name: "מבוא ל-AI & לוגיקה", lessonType: "תרגיל" },
    ])
  })
  test("current academic year and semester replace stale template values", () => {
    expect(registrationDefaults("2027b")).toMatchObject({
      academicYear: "2026",
      semesterCode: "2",
      department: "1821",
    })
  })
  test("the retained source is exactly the user-supplied attachment", async () => {
    const source = await readFile(new URL("../templates/registration-original.doc", import.meta.url))
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", source)))
      .map(byte => byte.toString(16).padStart(2,"0")).join("")
    expect(hash).toBe("a7a94a59512fb9166a1947d743f1f41d7f41b63d63b231b8e3167c1a80e405fc")
    expect(hash).toBe(manifest.sourceSha256)
  })
  test("fills a real binary DOC and changes only allocated text bytes", async () => {
    const original = await template()
    const before = new Uint8Array(original.slice(0))
    const file = await fillRegistrationTemplate(original, {
      ...completedDetails("2027a"), studentName: 'בדיקה <שם> & "טקסט"', studentId: "012345678",
    }, getRegistrationRows(courses, importSemesterCourses("2027a", info)))
    expect(file.type).toBe("application/msword")
    const result = new Uint8Array(await file.arrayBuffer())
    expect(Array.from(result.slice(0, 8))).toEqual([208,207,17,224,161,177,26,225])
    expect(result.length).toBe(before.length)
    const allowed = new Set(manifest.slots.flatMap(slot => slot.offsets))
    const changed = Array.from(result.keys()).filter(i => result[i] !== before[i])
    expect(changed.length).toBeGreaterThan(0)
    expect(changed.every(i => allowed.has(i))).toBe(true)
    const value = (key: string) => {
      const slot = manifest.slots.find(s => s.key === key)!
      return String.fromCharCode(...Array.from({ length: slot.length }, (_, i) =>
        result[slot.offsets[2*i]] | result[slot.offsets[2*i+1]] << 8)).replace(/[\u200b\u202a\u202c]/g, "")
    }
    expect(value("studentName")).toBe('בדיקה <שם> & "טקסט"')
    expect(Array.from({length:9}, (_, i) => value(`studentId.${i}`)).join("")).toBe("012345678")
    expect(value("rows.0.name")).toBe("מבוא ל-AI & לוגיקה - (שיעור)")
    expect(value("rows.1.group.1")).toBe("2")
    expect(value("rows.0.year.0") + value("rows.0.year.1")).toBe("26")
    expect(value("rows.2.name")).toBe("")
    expect(value("rows.13.courseId.0")).toBe("")
    expect(new Uint8Array(original)).toEqual(before)
  })
  test("15 groups produce two intact DOC forms instead of adding rows or dropping data", async () => {
    const rows = Array.from({length:15}, (_, i) => ({courseId:"01234567",group:String(i+1).padStart(2,"0"),name:`קורס ${i+1}`,lessonType:"שיעור"}))
    const download = await createRegistrationDownload(completedDetails("2027a"), rows, info, await template())
    expect(download.filename.endsWith(".zip")).toBe(true)
    const zip = await JSZip.loadAsync(await download.blob.arrayBuffer())
    expect(Object.keys(zip.files)).toHaveLength(2)
    for (const file of Object.values(zip.files)) {
      expect(file.name.endsWith(".doc")).toBe(true)
      expect((await file.async("uint8array")).length).toBe(manifest.byteLength)
    }
    const second = await zip.file("dibit-registration-2026-1-0123-2.doc")!.async("uint8array")
    const slot = manifest.slots.find(s => s.key === "rows.0.group.1")!
    expect(second[slot.offsets[0]]).toBe("5".charCodeAt(0))
    const single = await createRegistrationDownload(completedDetails("2027a"), rows.slice(0,14), info, await template())
    expect(single.filename.endsWith(".doc")).toBe(true)
  })
  test("refuses corrupt templates and only the identity fields the student can fix", async () => {
    const data = await template(), details = completedDetails("2027a"), rows = getRegistrationRows(courses, importSemesterCourses("2027a", info))
    const corrupt = data.slice(0); new Uint8Array(corrupt)[100] ^= 1
    await expect(fillRegistrationTemplate(corrupt, details, rows)).rejects.toThrow("תבנית")
    await expect(fillRegistrationTemplate(data, {...details,studentName:"a\u0007b"}, rows)).rejects.toThrow("בקרה")
    await expect(fillRegistrationTemplate(data, {...details,studentName:"א".repeat(101)}, rows)).rejects.toThrow("ארוך")
    await expect(fillRegistrationTemplate(data, {...details,studentId:"123"}, rows)).rejects.toThrow("9")
    await expect(fillRegistrationTemplate(data, details, [])).rejects.toThrow("יש לבחור")
  })
  test("preset and catalog values the student cannot edit never block the download", async () => {
    const data = await template()
    // Reproduces issue #14: a preset four-digit box demanded digits the dialog never asks for.
    const details = {...completedDetails("2027a"), department: "", framework: "9", degree: "\u0007תואר"}
    const rows = getRegistrationRows(courses, importSemesterCourses("2027a", info))
    const bytes = new Uint8Array(await (await fillRegistrationTemplate(data, details, rows)).arrayBuffer())
    expect(Array.from({length:4}, (_,i) => readSlot(bytes, `department.${i}`)).join("")).toBe("")
    expect(Array.from({length:3}, (_,i) => readSlot(bytes, `rows.0.framework.${i}`)).join("")).toBe("")
    expect(readSlot(bytes, "degree")).toBe("תואר")
    expect(readSlot(bytes, "rows.0.name")).toBe("מבוא ל-AI & לוגיקה - (שיעור)")
  })
  test("groups the boxes cannot hold are reported and skipped instead of failing the export", async () => {
    const rows = getRegistrationRows(courses, importSemesterCourses("2027a", info))
    const unusable = [{courseId:"L1",group:"01",name:"סמינר לאוטמן",lessonType:"שנתי"},{...rows[0],group:"001"}]
    expect(unusable.some(registrationRowFitsForm)).toBe(false)
    const download = await createRegistrationDownload(
      completedDetails("2027a"), [...rows, ...unusable], info, await template())
    expect(download.filename).toEndWith(".doc")
    expect(download.notes.join(" ")).toContain("L1/01")
    expect(download.notes.join(" ")).toContain("01234567/001")
    const bytes = new Uint8Array(await download.blob.arrayBuffer())
    expect(Array.from({length:4}, (_,i) => readSlot(bytes, `registeringDepartment.${i}`)).join("")).toBe("0123")
    expect(readSlot(bytes, "rows.2.name")).toBe("")
    await expect(createRegistrationDownload(completedDetails("2027a"), unusable, info, await template()))
      .rejects.toThrow("אינה מתאימה")
  })
  test("catalog names too long for a row are shortened and reported, not refused", async () => {
    const rows = [{courseId:"01234567",group:"01",name:"נ".repeat(200),lessonType:"שיעור"}]
    const download = await createRegistrationDownload(completedDetails("2027a"), rows, info, await template())
    const name = readSlot(new Uint8Array(await download.blob.arrayBuffer()), "rows.0.name")
    expect(name).toEndWith("…")
    expect(name.length).toBeLessThanOrEqual(160)
    expect(download.notes.join(" ")).toContain("קוצרו")
  })
})

describe("Google configuration and backup compatibility", () => {
  const legacy = {
    apiKey: "key",
    authDomain: "example.firebaseapp.com",
    projectId: "example",
    appId: "app",
  }
  test("no configuration and partial configuration retain local mode", () => {
    expect(getGoogleConfig({})).toBeUndefined()
    expect(
      getGoogleConfig({
        VITE_ENABLE_GOOGLE_SYNC: "true",
        VITE_FIREBASE_API_KEY: "key",
      }),
    ).toBeUndefined()
  })
  test("legacy config works; environment overrides it; explicit false disables it", () => {
    expect(getGoogleConfig({}, legacy)).toEqual(legacy)
    expect(
      getGoogleConfig({ VITE_FIREBASE_PROJECT_ID: "custom" }, legacy)
        ?.projectId,
    ).toBe("custom")
    expect(
      getGoogleConfig({ VITE_ENABLE_GOOGLE_SYNC: "false" }, legacy),
    ).toBeUndefined()
  })
  test("only the preview site saves its Google copy under the test name", () => {
    expect(googleCollection("preview.dib-it.noam-isaac.com")).toBe(
      "previewUsers",
    )
    expect(googleCollection("dib-it.noam-isaac.com")).toBe("users")
    expect(googleCollection("dib-it.vercel.app")).toBe("users")
    expect(googleCollection("127.0.0.1")).toBe("users")
  })
  test("old schedule backups restore, invalid course/group shapes do not", () => {
    expect(
      isScheduleBackup({
        courses: { "2027a": courses },
        semester: "2027a",
        theme: "apple",
      }),
    ).toBe(true)
    expect(isScheduleBackup({ courses: [] })).toBe(false)
    expect(
      isScheduleBackup({ courses: { "2027a": [{ id: "a", groups: [1] }] } }),
    ).toBe(false)
    expect(isScheduleBackup(null)).toBe(false)
  })
})

import examples from "./fixtures/registration-examples.json"
import catalogFixture from "./fixtures/registration-catalog-2025b.json"
import { getRegistrationDepartments, registrationCourseName } from "../src/registration"

const readSlot = (bytes: Uint8Array, key: string) => {
  const slot = manifest.slots.find(slot => slot.key === key)!
  return String.fromCharCode(...Array.from({length: slot.length}, (_, i) =>
    bytes[slot.offsets[i*2]] | bytes[slot.offsets[i*2+1]] << 8)).replace(/[\u200b\u202a\u202c]/g, "")
}

test("all six supplied forms retain their courses, lesson types, departments and leading zeroes", async () => {
  const catalog: SemesterCourses = {}, selected: {id: string; groups: string[]}[] = []
  const expected = Object.values(examples).flat()
  for (const row of expected) {
    const [, name, type] = row.name.match(/^(.*) - \((.*)\)$/)!
    catalog[row.courseId] ??= { name, faculty: (catalogFixture as SemesterCourses)[row.courseId]?.faculty, groups: [] }
    catalog[row.courseId]!.groups!.push({ group: row.group, lessons: [{type}] })
    selected.push({id: row.courseId, groups: [row.group]})
  }
  const rows = getRegistrationRows(selected, importSemesterCourses("2027a", catalog))
  expect(rows.map(registrationCourseName)).toEqual(expected.map(row => row.name))
  const departments = getRegistrationDepartments(rows, catalog)
  expect(departments["0627"].name).toBe("בלשנות")
  const download = await createRegistrationDownload(completedDetails("2025b"), rows, catalog, await template())
  const zip = await JSZip.loadAsync(await download.blob.arrayBuffer())
  expect(Object.keys(zip.files)).toHaveLength(6)
  for (const expectedRows of Object.values(examples)) {
    const code = expectedRows[0].courseId.slice(0,4)
    const bytes = await zip.file(`dibit-registration-2024-2-${code}-1.doc`)!.async("uint8array")
    expect(readSlot(bytes, "studentName")).toBe("ישראל ישראלי")
    expect(readSlot(bytes, "registeringDepartmentName")).toBe(departments[code].name)
    expect(Array.from({length:4}, (_,i) => readSlot(bytes, `registeringDepartment.${i}`)).join("")).toBe(code)
    for (const [i, row] of expectedRows.entries()) {
      expect(readSlot(bytes, `rows.${i}.name`)).toBe(row.name)
      expect(Array.from({length:8}, (_,j) => readSlot(bytes, `rows.${i}.courseId.${j}`)).join("")).toBe(row.courseId)
      expect(Array.from({length:2}, (_,j) => readSlot(bytes, `rows.${i}.group.${j}`)).join("")).toBe(row.group)
      expect(readSlot(bytes, `rows.${i}.semesterCode`)).toBe(row.semesterCode)
      expect(readSlot(bytes, `rows.${i}.year.0`) + readSlot(bytes, `rows.${i}.year.1`)).toBe("24")
    }
  }
})

test("missing identity is rejected; missing catalog text stays editable in Word", async () => {
  const rows = getRegistrationRows(courses, importSemesterCourses("2027a", info)), data = await template()
  await expect(fillRegistrationTemplate(data, {...completedDetails("2027a"), studentName: " "}, rows)).rejects.toThrow("שם תלמיד")
  await expect(fillRegistrationTemplate(data, {...completedDetails("2027a"), studentId: ""}, rows)).rejects.toThrow("9")
  const download = await createRegistrationDownload(completedDetails("2027a"), [
    {...rows[0], lessonType: ""}, {...rows[1], name: "", lessonType: "שיעור"},
  ], {}, data)
  const bytes = new Uint8Array(await download.blob.arrayBuffer())
  expect(readSlot(bytes, "registeringDepartmentName")).toBe("")
  expect(Array.from({length:4}, (_,i) => readSlot(bytes, `registeringDepartment.${i}`)).join("")).toBe("0123")
  expect(readSlot(bytes, "rows.0.name")).toBe(rows[0].name)
  expect(readSlot(bytes, "rows.1.name")).toBe("")
  expect(readSlot(bytes, "rows.1.group.1")).toBe("2")
  const cleaned = await fillRegistrationTemplate(data, completedDetails("2027a"), [{...rows[0], lessonType: "א\u0007ב"}])
  expect(readSlot(new Uint8Array(await cleaned.arrayBuffer()), "rows.0.name")).toBe("מבוא ל-AI & לוגיקה - (א ב)")
})

test("department names come from catalog data for any prefix, without guessing missing or conflicting names", () => {
  const rows = [
    {courseId: "01234567", name: "", lessonType: "", group: "01"},
    {courseId: "01234568", name: "", lessonType: "", group: "01"},
  ]
  expect(getRegistrationDepartments(rows, info)["0123"]).toEqual({code: "0123", name: "חוג בדיקה"})
  expect(getRegistrationDepartments(rows, {"01234567": {faculty: "פקולטה/שם חדש"}})["0123"].name).toBe("שם חדש")
  expect(getRegistrationDepartments(rows, {"01234567": {faculty: "פקולטה בלבד"}})["0123"].name).toBe("")
  const conflicting = {...info, "01234568": {faculty: "פקולטה/חוג אחר"}}
  expect(getRegistrationDepartments(rows, conflicting)["0123"].name).toBe("")
  expect(getRegistrationDepartments([...rows].reverse(), conflicting)["0123"].name).toBe("")
})
