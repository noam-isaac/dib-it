import assert from "node:assert/strict"
import { chromium, firefox, webkit } from "playwright"
import { createServer } from "vite"
import { evaluateSaved, savesFinished } from "./saved-workspace.mjs"

const engine = process.env.DIBIT_BROWSER ?? "chromium"
const lesson = (group, type, day, time) => ({ group, lecturer: "", lessons: [{ day, time, type, building: "", room: "" }] })
const exams = (first, second) => [["א", first], ["ב", second]].map(([moed, date]) => ({ moed, date, hour: "09:00", type: "בחינה סופית" }))
const CORE = "10000001", OTHER = "10000002", BLOCKED = "10000003", SECOND_EXAM = "10000004", ELECTIVE = "10000005",
  RIVAL = "10000006", CHANGE = "10000007", YEARLY = "10000008", TWICE = "10000009", SPRING = "10000010", UNCLEAR = "10000011"
const catalog = {
  [CORE]: { name: "קורס ליבה", exams: exams("07/03/2027", "02/04/2027"),
    groups: [lesson("01", "שיעור", "א", "10:00-12:00"), lesson("02", "תרגיל", "ב", "10:00-11:00"), lesson("03", "תרגיל", "ג", "10:00-11:00")] },
  [OTHER]: { name: "קורס נוסף", exams: exams("20/01/2027", "20/02/2027"), groups: [lesson("01", "שיעור", "ה", "08:00-10:00")] },
  [BLOCKED]: { name: "קורס חופף", exams: exams("30/01/2027", "28/02/2027"), groups: [lesson("01", "שיעור", "א", "11:00-13:00")] },
  [SECOND_EXAM]: { name: "קורס עם מועד שני", exams: exams("10/02/2027", "07/03/2027"), groups: [lesson("01", "שיעור", "ו", "08:00-10:00")] },
  [ELECTIVE]: { name: "קורס בחירה", exams: exams("25/01/2027", "25/02/2027"), groups: [lesson("01", "שיעור", "ד", "12:00-14:00")] },
  [RIVAL]: { name: "קורס בחירה מתחרה", exams: exams("25/01/2027", "26/02/2027"), groups: [lesson("01", "שיעור", "ד", "13:00-15:00")] },
  [CHANGE]: { name: "קורס שדורש החלפה", exams: exams("05/02/2027", "10/03/2027"), groups: [lesson("01", "שיעור", "ב", "10:00-12:00")] },
  [YEARLY]: { name: "קורס שנתי", exams: [], groups: [lesson("01", "שיעור", "א", "10:00-12:00")] },
  [TWICE]: { name: "קורס עם שתי התנגשויות", exams: exams("20/01/2027", "12/03/2027"), groups: [lesson("01", "שיעור", "א", "11:00-12:00")] },
  [UNCLEAR]: { name: "קורס עם נתונים סותרים", exams: [], groups: [lesson("01", "שיעור", "ו", "12:00-13:00"), lesson("01", "שיעור", "ו", "14:00-15:00")] },
}
const spring = { [YEARLY]: catalog[YEARLY],
  [OTHER]: { ...catalog[OTHER], exams: exams("21/06/2027", "21/07/2027"), groups: [lesson("01", "שיעור", "א", "11:00-13:00")] },
  [SPRING]: { name: "קורס אביב", exams: exams("20/06/2027", "20/07/2027"), groups: [lesson("01", "שיעור", "א", "11:00-13:00")] } }
const annual = { version: 1, years: { "2027": {
  source: "https://www.ims.tau.ac.il/Tal/KR/Search_P.aspx", filter: "ckSem=0", verifiedAt: "2026-12-01",
  groups: { [YEARLY]: ["01"] }, exams: { [YEARLY]: { verifiedAt: "2026-12-01T00:00:00Z", groups: { "01": [] } } },
} } }
const server = await createServer({ define: { "import.meta.env.VITE_ENABLE_GOOGLE_SYNC": '"false"' },
  cacheDir: `node_modules/.vite-test-considered-courses-${engine}`, server: { host: "127.0.0.1", port: 0 } })
let browser
try {
  await server.listen()
  browser = await ({ chromium, firefox, webkit })[engine].launch()
  const open = async (courses, { width = 1280, tab = "schedule", theme = "apple", colorScheme = "light", next = [], semester = "2027a" } = {}) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme })
    return openTab(context, { semester, tab, theme, degreeStartYear: "2027", school: "פקולטה", studyPlan: "תוכנית", courses: { "2027a": courses, "2027b": next } })
  }
  /** Another call with the same context opens a second tab of the same browser. */
  const openTab = async (context, stored) => {
    const page = await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on("pageerror", error => errors.push(error.message))
    await page.route("**/*", route => {
      const url = new URL(route.request().url())
      if (url.hostname !== "127.0.0.1") return route.abort()
      if (!url.pathname.startsWith("/data/")) return route.continue()
      const filename = url.pathname.split("/").pop()
      return route.fulfill({ json: filename === "info.json" ? { currentSemester: "2027a", semesters: {
        "2027a": { startDate: "2026-10-18", endDate: "2026-10-24" }, "2027b": { startDate: "2027-03-14", endDate: "2027-03-20" } } }
        : filename === "annual-groups.json" ? annual
        : filename === "plans-2027.json" ? { "פקולטה": { "תוכנית": { "בחירה": { count: 1, courses: Object.fromEntries(Object.keys(catalog).map(id => [id, { id }])) } } } }
        : filename === "courses.json" ? Object.fromEntries(Object.entries(catalog).map(([id, { name }]) => [id, { name, semesters: ["2027a", "2027b"] }]))
        : filename === "courses-2027a.json" ? catalog : filename === "courses-2027b.json" ? spring : {} })
    })
    await page.addInitScript(workspace => {
      localStorage.setItem("Dib It Fork Intro Seen", "true")
      if (!localStorage.getItem("Dib It")) localStorage.setItem("Dib It", workspace)
    }, JSON.stringify(stored))
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`)
    await page.locator("#course-list[aria-busy=false]").waitFor()
    const [first] = stored.courses[stored.semester]
    if (first) await page.locator(`#course-${first.id}`).waitFor()

    const card = id => page.locator(`#course-${id}`)
    const saved = (semester = "2027a") => evaluateSaved(page, semester => {
      const workspace = JSON.parse(localStorage.getItem("Dib It"))
      return (workspace.plans?.[0] ?? workspace).courses[semester] ?? [] // The first change converts the older format above.
    }, semester)
    const savedMarks = async semester => (await saved(semester)).map(({ id, considering }) => considering ? `${id}?` : id)
    const shown = () => page.locator("#course-list > [id^=course-], #course-list > h3").evaluateAll(items =>
      items.map(item => item.id.replace("course-", "") || item.textContent))
    /** Every note of a course or of the alert, as "red", "yellow" or "calm" with its text. */
    const notes = scope => scope.locator(".clash-line[data-tone]").evaluateAll(items => items.map(item => `${item.dataset.tone}: ${item.textContent.trim()}`))
    const expand = name => page.getByRole("button", { name, exact: true, expanded: false }).click()
    const alert = page.getByRole("alert").filter({ hasText: "נוסף למערכת" })
    const add = async id => {
      const search = page.getByPlaceholder("חיפוש קורסים להוספה")
      await search.fill(id)
      await page.getByRole("option", { name: new RegExp(id) }).click()
      await card(id).waitFor()
    }
    const consider = id => card(id).getByRole("button", { name: "אולי?", exact: true }).click()
    const decide = id => card(id).getByRole("button", { name: "סימון כבטוח", exact: true }).click()
    const finish = async () => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scrolling")
      assert.deepEqual(errors, [])
      await context.close()
    }
    return { page, tab: () => openTab(context, stored), card, saved, savedMarks, shown, notes, expand, alert, add, consider, decide, finish }
  }
  const sure = (id, ...groups) => ({ id, groups })
  const maybe = (id, ...groups) => ({ id, groups, considering: true })
  const core = sure(CORE, "01", "02")
  const hours = (tone, name) => `${tone}: חופף ל${name} בכל בחירת קבוצות`, redHours = name => hours("red", name), calmHours = name => hours("calm", name)

  const marking = async width => {
    const { page, card, saved, savedMarks, shown, expand, consider, finish } = await open([core, sure(ELECTIVE, "01"), sure(OTHER, "01")], { width })
    const before = await saved()
    assert.deepEqual(await shown(), [CORE, ELECTIVE, OTHER], "older schedules look as before")
    assert.equal(await page.getByText("אולי", { exact: true }).count(), 0)
    await page.getByText("שעות: 7", { exact: true }).waitFor()

    await consider(ELECTIVE)
    await page.getByRole("heading", { name: "אולי (1)", exact: true }).waitFor()
    // The card moves and its button is replaced, but keyboard focus stays with the course.
    const focused = () => page.evaluate(() => [document.activeElement.closest("[id^=course-]")?.id, document.activeElement.textContent])
    assert.deepEqual(await focused(), [`course-${ELECTIVE}`, "בטוח"])
    assert.deepEqual(await savedMarks(), [CORE, `${ELECTIVE}?`, OTHER], "the saved order does not change")
    assert.deepEqual(await shown(), [CORE, OTHER, "אולי (1)", ELECTIVE])
    assert.equal(await card(ELECTIVE).getByRole("link").count(), 0, "a considered course is compact")
    assert.equal(await card(ELECTIVE).getByRole("checkbox").count(), 0, "its groups are folded away")
    await expand("קורס בחירה")
    await card(ELECTIVE).getByRole("checkbox", { name: "קבוצה 01", exact: true, checked: true }).waitFor()
    assert.ok(await card(CORE).getByRole("link").count() > 0, "a sure card keeps the chosen view")
    await page.getByText("שעות: 5", { exact: true }).waitFor()
    await page.getByText("ועוד 2 אולי", { exact: true }).waitFor()

    // Arrows skip the considered course that is saved between the two sure ones.
    assert.equal(await card(ELECTIVE).getByRole("button", { name: /הזזת הקורס/ }).count(), 0)
    await card(CORE).getByRole("button", { name: "הזזת הקורס למטה" }).click()
    assert.deepEqual(await shown(), [OTHER, CORE, "אולי (1)", ELECTIVE])
    await card(CORE).getByRole("button", { name: "הזזת הקורס למעלה" }).click()

    await card(ELECTIVE).getByRole("button", { name: "סימון כבטוח", exact: true }).focus()
    await page.keyboard.press("Enter")
    await card(ELECTIVE).getByRole("button", { name: "אולי?", exact: true }).waitFor()
    assert.deepEqual(await focused(), [`course-${ELECTIVE}`, "אולי?"])
    assert.deepEqual(await saved(), before, "deciding leaves no trace of the mark")
    assert.deepEqual(await shown(), [CORE, ELECTIVE, OTHER])
    await finish()
  }

  const alerts = async width => {
    const { page, card, savedMarks, notes, alert, add, consider, decide, finish } = await open([core, sure(OTHER, "01")], { width })
    const press = name => alert.getByRole("button", { name, exact: true }).click()
    await add(BLOCKED)
    await alert.waitFor()
    assert.deepEqual(await notes(alert), [calmHours("קורס ליבה")])
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the alert fits the screen")
    await press("סימון ״אולי״")
    await alert.waitFor({ state: "detached" })
    assert.deepEqual(await savedMarks(), [CORE, OTHER, `${BLOCKED}?`])
    assert.equal(await page.evaluate(() => document.activeElement.id), "course-list", "focus stays near the cards when the alert closes")
    assert.deepEqual([await notes(card(CORE)), await notes(card(BLOCKED))], [[], [redHours("קורס ליבה")]], "only the considered card is red")
    await card(BLOCKED).getByRole("button", { name: "הסרת הקורס" }).click()

    await add(BLOCKED)
    await press("ביטול ההוספה")
    await alert.waitFor({ state: "detached" })
    assert.deepEqual(await savedMarks(), [CORE, OTHER])

    await add(BLOCKED)
    await press("שניהם ״אולי״")
    await alert.waitFor({ state: "detached" })
    assert.deepEqual(await savedMarks(), [`${CORE}?`, OTHER, `${BLOCKED}?`])
    assert.deepEqual([await notes(card(CORE)), await notes(card(BLOCKED))], [[], []])
    await card(BLOCKED).getByRole("button", { name: "הסרת הקורס" }).click()
    await decide(CORE)

    await add(TWICE)
    await alert.waitFor()
    assert.deepEqual(await notes(alert), [calmHours("קורס ליבה"), "calm: מועד א' באותו יום עם מועד א' של קורס נוסף (20.1)"])
    assert.equal(await alert.getByRole("button", { name: "שניהם ״אולי״" }).count(), 0, "two sure courses are in the way")
    await press("ביטול ההוספה")

    await add(CHANGE)
    await alert.waitFor()
    assert.deepEqual(await notes(alert), ["calm: משתלב רק אחרי החלפת קבוצה בקורס ליבה"])
    await alert.getByRole("button", { name: "סגירה" }).click()
    await alert.waitFor({ state: "detached" })
    assert.deepEqual(await savedMarks(), [CORE, OTHER, CHANGE], "closing keeps the course")

    // Typing the full name of a course that is already here adds nothing, so there is nothing to undo.
    await page.getByPlaceholder("חיפוש קורסים להוספה").fill(`${catalog[CHANGE].name} (${CHANGE})`)
    await page.waitForFunction(() => document.querySelector("input[placeholder='חיפוש קורסים להוספה']").value === "")
    assert.equal(await alert.count(), 0)

    // An addition without a clash leaves the open alert about the earlier one.
    await add(BLOCKED)
    await alert.waitFor()
    await add(ELECTIVE)
    assert.match(await alert.innerText(), /קורס חופף נוסף למערכת/)
    await press("ביטול ההוספה")
    await alert.waitFor({ state: "detached" })
    assert.deepEqual(await savedMarks(), [CORE, OTHER, CHANGE, ELECTIVE], "undo removes the course that the alert names")

    // A clash that starts later is not news about an addition that was fine at the time.
    await consider(CORE)
    await add(BLOCKED)
    assert.equal(await alert.count(), 0, "no sure course is in the way")
    await decide(CORE)
    await card(CORE).getByRole("button", { name: "אולי?", exact: true }).waitFor()
    assert.equal(await alert.count(), 0, "marking the older course sure does not announce the newer one")
    await finish()
  }

  const clashes = async () => {
    const { page, card, notes, consider, finish } = await open([core, sure(BLOCKED, "01"), maybe(SECOND_EXAM, "01"), maybe(ELECTIVE, "01"), maybe(RIVAL, "01")])
    assert.deepEqual([await notes(card(CORE)), await notes(card(BLOCKED))], [[], []], "two sure courses carry no warning")
    assert.deepEqual(await notes(card(SECOND_EXAM)), ["red: מועד ב' באותו יום עם מועד א' של קורס ליבה (7.3)"])
    for (const [id, other] of [[ELECTIVE, "קורס בחירה מתחרה"], [RIVAL, "קורס בחירה"]]) {
      assert.deepEqual(await notes(card(id)), [])
      await card(id).getByText(`מתנגש עם ${other}`, { exact: true }).waitFor()
    }
    const tile = name => page.locator("#schedule-container").getByText(`${name} (שיעור)`, { exact: true }).evaluate(title => {
      const tile = title.closest("[style*='grid-']")
      return [tile.matches("[style*='--considered']") ? "pale" : "full", getComputedStyle(tile).outlineStyle]
    })
    assert.deepEqual(await Promise.all(["קורס ליבה", "קורס חופף", "קורס בחירה", "קורס בחירה מתחרה", "קורס עם מועד שני"].map(tile)),
      [["full", "none"], ["full", "none"], ["pale", "none"], ["pale", "none"], ["pale", "none"]])
    await consider(BLOCKED)
    await card(BLOCKED).getByRole("button", { name: "סימון כבטוח", exact: true }).waitFor()
    assert.deepEqual([await tile("קורס ליבה"), await tile("קורס חופף")], [["full", "none"], ["pale", "none"]], "overlapping tiles carry no outline")
    await finish()
  }

  /** Edits are shown before they are stored, and another tab may save or fail in between. */
  const simultaneous = async () => {
    const [first, second] = [[core, sure(OTHER)], [core]]
    const openBoth = async courses => {
      const one = await open(courses), two = await one.tab()
      // While the second tab holds the lock, every save waits in the order it was requested.
      await two.page.evaluate(() => new Promise(held => {
        void navigator.locks.request("Dib It workspace", () => new Promise(release => { window.__release = release; held() }))
      }))
      return { one, two, release: async () => { await two.page.evaluate(() => window.__release()); await savesFinished(one.page) } }
    }
    const press = ({ alert }, name) => alert.getByRole("button", { name, exact: true }).click()
    const group = ({ card }, id) => card(id).getByRole("checkbox", { name: "קבוצה 01", exact: true }).check()

    const edits = await openBoth(first)
    await group(edits.two, OTHER)
    await edits.one.consider(OTHER)
    await edits.one.add(BLOCKED)
    await press(edits.one, "ביטול ההוספה")
    await edits.one.alert.waitFor({ state: "detached" })
    await edits.release()
    assert.deepEqual(await edits.two.saved(), [core, maybe(OTHER, "01")], "a mark keeps the other tab's group, and undo works before the addition is stored")
    await edits.one.finish()

    const same = await openBoth(second)
    await same.two.add(BLOCKED)
    await group(same.two, BLOCKED)
    await same.one.add(BLOCKED)
    await same.one.alert.waitFor()
    await same.release()
    await same.one.alert.waitFor({ state: "detached" })
    assert.deepEqual(await same.one.saved(), [core, sure(BLOCKED, "01")], "a course that another tab added first cannot be undone here")
    await same.one.finish()

    const failing = await openBoth(second)
    await failing.one.page.evaluate(() => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key !== "Dib It") return setItem.call(this, key, value)
        Storage.prototype.setItem = setItem
        throw new DOMException("quota", "QuotaExceededError")
      }
    })
    await failing.one.add(BLOCKED)
    await press(failing.one, "שניהם ״אולי״")
    await failing.release()
    await failing.one.page.getByText("השינוי לא נשמר", { exact: true }).waitFor()
    assert.deepEqual(await failing.one.saved(), [core], "when the addition fails, its answer does not change the sure course")
    assert.deepEqual(await failing.one.shown(), [CORE])
    await failing.one.page.context().close()
  }

  /** Leaving the groups empty is not a way to say "maybe": such a course counts, and only its lessons wait. */
  const noGroups = async () => {
    const { page, card, consider, finish } = await open([sure(CORE)], { tab: "exams" })
    await card(CORE).getByText("עוד לא נבחרו קבוצות", { exact: true }).waitFor()
    await page.getByText(/^שעות: [1-9]/).waitFor()
    const exams = page.locator("#content").getByText(catalog[CORE].name)
    assert.ok(await exams.count() > 0, "the exams of a sure course do not wait for its groups")
    await consider(CORE)
    await page.getByText("שעות: 0", { exact: true }).waitFor()
    assert.ok(await exams.count() > 0, "an undecided course keeps its exams on screen")
    await page.getByText("(אולי)").first().waitFor()
    await finish()
  }

  const examsTab = async () => {
    const { page, notes, card, consider, finish } = await open([core, sure(SECOND_EXAM, "01"), maybe(ELECTIVE, "01"), maybe(RIVAL, "01")], { tab: "exams" })
    assert.deepEqual(await notes(card(CORE)), [], "only the exam calendar shows two sure exams on one day in red")
    const frame = async date => {
      const day = page.getByRole("button", { name: `חיפוש מבחנים בתאריך ${date}`, exact: true })
      while (!await day.count() || await day.getAttribute("data-outside") !== null) await page.locator("button[data-direction=next]").click()
      return day.locator("div").first().evaluate(element => { const { borderTopWidth, borderTopColor } = getComputedStyle(element); return [parseFloat(borderTopWidth), ...borderTopColor.match(/\d+/g).slice(0, 3).map(Number)] })
    }
    const calm = await frame("2027-01-25")
    assert.ok(Math.abs(calm[1] - calm[2]) < 30, `two considered exams are gray, not red: ${calm}`)
    assert.deepEqual(await frame("2027-03-07"), [3, 255, 0, 0])
    const gaps = () => page.locator("#content h3 + div").innerText()
    assert.deepEqual((await gaps()).split(/\s*→\s*/), ["10/2", "25", "0", "26"], "the gaps skip considered exams")
    await consider(SECOND_EXAM)
    await page.waitForFunction(() => document.querySelector("#content h3 + div").textContent.startsWith("7/3"))
    const mixed = await frame("2027-03-07")
    assert.ok(mixed[0] < 2 && mixed[1] > mixed[2] + 100, `a sure and a considered exam get a thin red frame: ${mixed}`)
    await page.getByRole("button", { name: "חיפוש מבחנים בתאריך 2027-03-07", exact: true }).click()
    const found = name => page.locator(".exam-search-row", { hasText: name }).first()
    await found("קורס ליבה").getByText("במערכת שלי").waitFor()
    await found("קורס עם מועד שני").getByText("· אולי").waitFor()
    await finish()
  }

  const plan = async () => {
    const { page, savedMarks, consider, finish } = await open([core], { tab: "study-plan" })
    const row = id => page.locator(`.plan-row[data-course="${id}"]`)
    await row(BLOCKED).getByText("חפיפת שעות", { exact: true }).waitFor()
    await row(ELECTIVE).getByRole("button", { name: "אולי?", exact: true }).click()
    await row(ELECTIVE).getByText("אולי", { exact: true }).waitFor()
    await row(OTHER).getByRole("button", { name: "הוספה", exact: true }).click()
    await row(OTHER).getByText("נמצא במערכת", { exact: true }).waitFor()
    assert.deepEqual(await savedMarks(), [CORE, `${ELECTIVE}?`, OTHER])
    assert.doesNotMatch(await row(RIVAL).innerText(), /חפיפת שעות|באותו יום/, "a considered course causes no warnings")
    await consider(CORE)
    await row(BLOCKED).getByText("חפיפת שעות", { exact: true }).waitFor({ state: "detached" })
    await finish()

    // An undecided course is still being weighed: it keeps its warnings and is not hidden as a course that was taken.
    const weighing = await open([core, maybe(BLOCKED, "01")], { tab: "study-plan" })
    const weighed = id => weighing.page.locator(`.plan-row[data-course="${id}"]`)
    await weighed(BLOCKED).getByText("חפיפת שעות", { exact: true }).waitFor()
    assert.equal(await weighed(BLOCKED).getByRole("button", { name: "הוספה", exact: true }).count(), 0, "it cannot be added twice")
    await weighing.page.getByText("הסתר קורסים שנלקחו", { exact: true }).click()
    await weighed(CORE).waitFor({ state: "detached" })
    await weighed(BLOCKED).getByText("אולי", { exact: true }).waitFor()
    await weighing.finish()

    // From another semester, only the sure course counts as taken.
    const later = await open([sure(OTHER, "01"), maybe(ELECTIVE, "01")], { tab: "study-plan", semester: "2027b", next: [sure(SPRING, "01")] })
    await later.page.locator(`.plan-row[data-course="${OTHER}"]`).getByText("נלקח בסמסטר 2027א'", { exact: true }).waitFor()
    assert.doesNotMatch(await later.page.locator(`.plan-row[data-course="${ELECTIVE}"]`).innerText(), /נלקח|מתוכנן/)
    await later.finish()
  }

  const yearly = async () => {
    const { page, card, savedMarks, alert, add, consider, decide, finish } = await open([core])
    await add(YEARLY)
    await alert.waitFor()
    assert.deepEqual(await savedMarks("2027b"), [YEARLY])
    await alert.getByRole("button", { name: "ביטול ההוספה" }).click()
    await card(YEARLY).waitFor({ state: "detached" })
    assert.deepEqual([await savedMarks(), await savedMarks("2027b")], [[CORE], []], "undo removes both entries")

    await add(YEARLY)
    await alert.getByRole("button", { name: "סימון ״אולי״" }).click()
    await alert.waitFor({ state: "detached" })
    assert.deepEqual([await savedMarks(), await savedMarks("2027b")], [[CORE, `${YEARLY}?`], [`${YEARLY}?`]])
    await decide(YEARLY)
    assert.deepEqual([await savedMarks(), await savedMarks("2027b")], [[CORE, YEARLY], [YEARLY]])
    await card(YEARLY).getByRole("button", { name: "הסרת הקורס" }).click()

    await page.getByRole("button", { name: "תוכנית", exact: true }).click()
    await page.locator(`.plan-row[data-course="${YEARLY}"]`).getByRole("button", { name: "אולי?", exact: true }).click()
    await card(YEARLY).waitFor()
    assert.deepEqual(await savedMarks("2027b"), [`${YEARLY}?`], "the new entry in the other semester inherits the mark")
    await page.locator("#semester-selector").click()
    await page.getByRole("option").nth(1).click()
    await decide(YEARLY)
    await consider(YEARLY)
    await decide(YEARLY)
    assert.deepEqual([await savedMarks(), await savedMarks("2027b")], [[CORE, YEARLY], [YEARLY]])
    await finish()
  }

  const otherSemester = async () => {
    const { savedMarks, notes, alert, card, add, finish } = await open([sure(OTHER, "01")], { next: [sure(SPRING, "01")] })
    await add(YEARLY)
    await alert.waitFor()
    assert.deepEqual(await notes(alert), [calmHours("קורס אביב (סמסטר ב')")], "the clash is in the semester that is not shown")
    await alert.getByRole("button", { name: "שניהם ״אולי״", exact: true }).click()
    await alert.waitFor({ state: "detached" })
    assert.deepEqual([await savedMarks(), await savedMarks("2027b")], [[OTHER, `${YEARLY}?`], [`${SPRING}?`, `${YEARLY}?`]])
    assert.deepEqual(await notes(card(YEARLY)), [])
    await finish()

    // Not decided yet when to take it: the same course is saved in both semesters, and only one of them clashes.
    const twice = await open([sure(OTHER, "01")], { next: [sure(OTHER, "01")] })
    await twice.add(YEARLY)
    assert.deepEqual(await twice.notes(twice.alert), [calmHours("קורס נוסף (סמסטר ב')")])
    await twice.alert.getByRole("button", { name: "שניהם ״אולי״", exact: true }).click()
    await twice.alert.waitFor({ state: "detached" })
    assert.deepEqual([await twice.savedMarks(), await twice.savedMarks("2027b")], [[OTHER, `${YEARLY}?`], [`${OTHER}?`, `${YEARLY}?`]])
    assert.deepEqual(await twice.notes(twice.card(YEARLY)), [])
    await twice.finish()
  }

  /** The other semester is only for annual courses, so it must not slow down the one that is shown. */
  const loading = async () => {
    const first = Promise.withResolvers(), requests = []
    const page = await browser.newPage()
    await page.route("**/data/**", async route => {
      const filename = route.request().url().split("/").pop().split("?")[0]
      if (filename.startsWith("courses-")) requests.push(filename)
      if (filename === "courses-2027a.json") await first.promise
      await route.fulfill({ json: filename === "info.json" ? { currentSemester: "2027a", semesters: { "2027a": {}, "2027b": {} } }
        : filename === "annual-groups.json" ? annual : filename.startsWith("courses-") ? catalog : {} })
    })
    await page.addInitScript(() => localStorage.setItem("Dib It", JSON.stringify({ semester: "2027a", tab: "schedule", courses: {} })))
    const settled = page.waitForResponse(/annual-groups/)
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`)
    await settled
    await page.waitForTimeout(300)
    assert.deepEqual(requests, ["courses-2027a.json"], "the shown semester is downloaded alone")
    first.resolve()
    await page.waitForResponse(/courses-2027b/)
    await page.close()
  }

  const exporting = async () => {
    const { page, card, consider, finish } = await open([core, maybe(ELECTIVE, "01"), maybe(UNCLEAR, "01")])
    const menu = async name => {
      await page.getByRole("button", { name: "פעולות", exact: true }).click()
      await page.getByRole("menuitem", { name, exact: true }).click()
    }
    // Contradictory data of a considered course does not block a file that leaves the course out.
    await card(UNCLEAR).getByText(/נתונים סותרים במקור/).waitFor()
    const downloads = []
    page.on("download", download => downloads.push(download))
    const downloading = page.waitForEvent("download")
    await menu("ייצוא ל-Apple/Google Calendar")
    const chunks = []
    for await (const chunk of await (await downloading).createReadStream()) chunks.push(chunk)
    const calendar = Buffer.concat(chunks).toString().replace(/\r?\n[ \t]/g, "")
    assert.equal(calendar.match(/BEGIN:VEVENT/g).length, 4, "two lessons and two exams of the sure course")
    assert.ok(calendar.includes("קורס ליבה") && !calendar.includes("קורס בחירה"))
    await page.getByText(/קורסים שסומנו ״אולי״ לא נכללו: קורס בחירה, קורס עם נתונים סותרים\./).waitFor()
    // Nor does it block the form, which offers only the courses it can hold.
    await menu("יצירת טופס רישום ב-Word")
    const dialog = page.getByRole("dialog")
    await dialog.getByRole("checkbox", { name: "לכלול גם קורסים שסומנו ״אולי״ (1)" }).waitFor()
    await dialog.getByText("לא ניתן לכלול בגלל נתונים סותרים במקור: קורס עם נתונים סותרים.", { exact: true }).waitFor()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    await card(UNCLEAR).getByRole("button", { name: "הסרת הקורס" }).click()

    await menu("יצירת טופס רישום ב-Word")
    await dialog.getByRole("cell", { name: "קורס ליבה" }).first().waitFor()
    assert.equal(await dialog.getByRole("cell", { name: "קורס בחירה" }).count(), 0)
    await dialog.getByRole("checkbox", { name: "לכלול גם קורסים שסומנו ״אולי״ (1)" }).check()
    await dialog.getByRole("cell", { name: "קורס בחירה" }).waitFor()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })
    await menu("המלצות בידינג אוטומטיות")
    await dialog.getByRole("checkbox", { name: "לכלול גם קורסים שסומנו ״אולי״ (1)" }).waitFor()
    await page.keyboard.press("Escape")
    await dialog.waitFor({ state: "detached" })

    await consider(CORE)
    await menu("ייצוא ל-Apple/Google Calendar")
    await page.getByText("אין קורסים בטוחים לייצוא", { exact: true }).waitFor()
    await page.getByText("קורסים שסומנו ״אולי״ לא נכללו: קורס ליבה, קורס בחירה.", { exact: true }).waitFor()
    assert.equal(downloads.length, 1, "nothing is exported without a sure course")
    await finish()
  }

  /** A pale tile has almost no fill, so its text must follow the page and not the tile: light on dark, dark on paper. */
  const readable = async theme => {
    const { page, finish } = await open([core, maybe(ELECTIVE, "01")], { theme, colorScheme: "dark" })
    const title = page.locator("#schedule-container").getByText("קורס בחירה (שיעור)", { exact: true })
    /** The brightest channel of a color as it is painted over the page. */
    const painted = (locator, property, page) => locator.evaluate((element, [property, page]) => {
      const canvas = document.createElement("canvas").getContext("2d")
      for (const color of [page, getComputedStyle(element)[property]]) {
        canvas.fillStyle = color
        canvas.fillRect(0, 0, 1, 1)
      }
      return Math.max(...canvas.getImageData(0, 0, 1, 1).data.slice(0, 3))
    }, [property, page])
    assert.ok(await painted(title, "color", "#242424") > 140, "light text on the dark page")
    // The saved image is made from a copy of the timetable alone, placed outside everything that surrounds it here.
    const [shown, copied] = await page.evaluate(() => {
      const colors = root => [...root.querySelectorAll("[style*='--considered'], [style*='--considered'] > div")].map(item => {
        const { backgroundColor, color, borderLeftWidth } = getComputedStyle(item)
        return [backgroundColor, color, borderLeftWidth]
      })
      const original = document.querySelector("#schedule-container"), wrapper = document.createElement("div")
      wrapper.append(original.cloneNode(true))
      document.body.append(wrapper)
      const result = [colors(original), colors(wrapper)]
      wrapper.remove()
      return result
    })
    assert.ok(shown.length > 1)
    assert.deepEqual(copied, shown, "an undecided course is as pale in the saved image")
    const dark = { id: ELECTIVE, groups: ["01"], considering: true, color: "#101040" }
    const { card: darkCard, finish: finishDark } = await open([core, dark], { theme, colorScheme: "dark" })
    const dot = await painted(darkCard(ELECTIVE).locator(".considered-dot"), "backgroundColor", "#242424")
    assert.ok(dot > 85, `a dark course color still has a visible dot: ${dot}`)
    await finishDark()
    await page.emulateMedia({ media: "print" })
    assert.ok(await painted(title, "color", "white") < 60, "dark text on paper")
    await page.emulateMedia({ media: "screen" })
    await finish()
  }

  await Promise.all([marking(1280), marking(390), alerts(1280), alerts(390)])
  await Promise.all([clashes(), examsTab(), noGroups(), plan(), simultaneous()])
  await Promise.all([yearly(), otherSemester(), exporting(), readable("apple"), readable("google"), loading()])
  console.log(`PASS ${engine} considered courses: marking, saved order, addition alert, simultaneous tabs, red and quiet clashes, exams, study plan, annual courses, calendar, forms, dark and print, 390px`)
} finally {
  await browser?.close()
  await server.close()
}
