import assert from "node:assert/strict"
import { chromium } from "playwright"
import { createServer } from "vite"

const range = (startDate, endDate) => ({ startDate: `${startDate} 00:00:00`, endDate: `${endDate} 00:00:00` })
// The feed's own value is a year behind, as it was in production.
const info = { currentSemester: "2026a", semesters: {
  "2026a": range("October 26, 2025", "January 25, 2026"), "2026b": range("March 15, 2026", "July 3, 2026"),
  "2027a": range("October 18, 2026", "January 18, 2027"), "2027b": range("March 3, 2027", "June 27, 2027"),
} }
const id = "12345678"
// Dark pages show this category's text in white, light pages in black.
const category = "שנה א' - סמסטר א' - קורסי חובה"
const catalog = { [id]: { name: "קורס בדיקה", groups: [] } }
const server = await createServer({ define: { "import.meta.env.VITE_ENABLE_GOOGLE_SYNC": '"false"' },
  cacheDir: "node_modules/.vite-test-current-semester", server: { host: "127.0.0.1", port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch()
  const open = async (now, workspace, colorScheme = "light") => {
    // A zone behind Jerusalem, so the browser's own calendar day can differ.
    const page = await browser.newPage({ timezoneId: "America/Los_Angeles", colorScheme, viewport: { width: 1280, height: 900 } })
    page.setDefaultTimeout(10000)
    await page.clock.setFixedTime(new Date(now))
    const errors = []
    page.on("pageerror", error => errors.push(error.message))
    await page.route("**/*", route => {
      const url = new URL(route.request().url())
      if (url.hostname !== "127.0.0.1") return route.abort()
      if (!url.pathname.startsWith("/data/")) return route.continue()
      const filename = url.pathname.split("/").pop()
      return route.fulfill({ json: filename === "info.json" ? info
        : filename === "plans-2026.json" ? { "פקולטה": { "תוכנית": { [category]: { count: 1, courses: { [id]: { id, weight: "4" } } } } } }
        : filename === "courses.json" ? { [id]: { name: "קורס בדיקה", semesters: Object.keys(info.semesters) } }
        : filename.startsWith("courses-") ? catalog : {} })
    })
    await page.addInitScript(workspace => {
      localStorage.setItem("Dib It Fork Intro Seen", "true")
      if (workspace) localStorage.setItem("Dib It", workspace)
    }, workspace && JSON.stringify(workspace))
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`)
    await page.locator("input[placeholder='חיפוש קורסים להוספה']:enabled").waitFor()
    await page.waitForLoadState("networkidle")
    return { page, errors, semester: await page.locator("#semester-selector").inputValue(),
      stored: await page.evaluate(() => localStorage.getItem("Dib It")) }
  }

  for (const [name, now, expected] of [
    ["running semester", "2026-12-24T10:00:00Z", "תשפ״ז א'"],
    ["last day", "2027-01-18T21:30:00Z", "תשפ״ז א'"],
    ["next day in Jerusalem only", "2027-01-18T22:30:00Z", "תשפ״ז ב'"],
    ["summer break", "2026-08-15T10:00:00Z", "תשפ״ז א'"],
    ["no later dates", "2027-07-15T10:00:00Z", "תשפ״ז ב'"],
  ]) {
    const { page, errors, semester, stored } = await open(now)
    assert.equal(semester, expected, name)
    assert.equal(stored, null, "opening the app saves nothing")
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`PASS new visitor, ${name}: ${semester}`)
  }

  // The calendar export reads the feed again, here after the semester has ended.
  const overnight = await open("2027-01-18T21:30:00Z")
  await overnight.page.clock.setFixedTime(new Date("2027-01-18T22:30:00Z"))
  await overnight.page.getByRole("button", { name: "פעולות", exact: true }).click()
  await overnight.page.getByRole("menuitem", { name: /Google Calendar/ }).click()
  await overnight.page.getByText("הייצוא נכשל", { exact: true }).waitFor()
  assert.equal(await overnight.page.locator("#semester-selector").inputValue(), overnight.semester, "an open page keeps its semester")
  assert.deepEqual(overnight.errors, [])
  await overnight.page.close()
  console.log("PASS a page left open past the end of the semester keeps it")

  const workspace = (semester, courseSemester) => ({
    version: 1, semester, tab: "study-plan", activePlanId: "first", plans: [{
      id: "first", name: "מערכת", degreeStartYear: "2026", school: "פקולטה", studyPlan: "תוכנית",
      courses: { [courseSemester]: [{ id }] },
    }],
  })
  for (const [name, now, semester, courseSemester, label, status, colorScheme, text] of [
    ["started", "2026-12-24T10:00:00Z", "2026a", "2027a", "תשפ״ו א'", "נלקח בסמסטר 2027א'", "light", "rgb(0, 0, 0)"],
    ["next, not started", "2027-02-10T10:00:00Z", "2027a", "2027b", "תשפ״ז א'", "מתוכנן לסמסטר 2027ב'", "dark", "rgb(255, 255, 255)"],
  ]) {
    const saved = workspace(semester, courseSemester)
    const { page, errors, semester: shown, stored } = await open(now, saved, colorScheme)
    assert.equal(shown, label, "a saved semester is kept")
    await page.locator(`.plan-row[data-course="${id}"]`).getByText(status, { exact: true }).waitFor()
    assert.equal(await page.locator(".plan-category").evaluate(element => getComputedStyle(element).color), text, `${colorScheme} category text`)
    assert.equal(stored, JSON.stringify(saved), "opening the app does not rewrite saved data")
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`PASS saved semester ${semester}: a course in the ${name} semester shows "${status}"`)
  }
} finally {
  await browser?.close()
  await server.close()
}
