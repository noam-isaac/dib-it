import assert from "node:assert/strict"
import { chromium, firefox, webkit } from "playwright"
import { createServer } from "vite"
import { prepareAnnualFeed } from "./annual-fixture.mjs"
import { evaluateSaved, savesFinished } from "./saved-workspace.mjs"

// Two real tabs change the same stored workspace at the same moment. Every scenario controls the
// overlap instead of relying on luck; only the last one repeats uncontrolled simultaneous clicks.
const engine = process.env.DIBIT_BROWSER ?? "chromium"
const LOCK = "Dib It workspace"
const ids = ["11111111", "22222222", "33333333"]
const catalog = Object.fromEntries(ids.map((id, index) => [id, {
  name: `קורס ${index + 1}`,
  groups: ["01", "02"].map(group => ({ group, lessons: [{ day: "א", time: "08:00-10:00", type: "שיעור" }] })),
}]))
const initial = {
  schemaVersion: 1, semester: "2026a", tab: "schedule", theme: "apple", activePlanId: "first",
  plans: [
    { id: "first", name: "First plan", courses: { "2026a": ids.map(id => ({ id, groups: ["01"] })) } },
    { id: "second", name: "Second plan", courses: { "2026a": [{ id: ids[2], groups: ["02"] }] } },
  ],
}
const cloudStub = `
import { useState } from "react"
const signedIn = window.__cloud !== undefined
export const auth = { currentUser: signedIn ? { uid: "test-user" } : null }
export const firestore = {}, app = {}
export class Timestamp { constructor(ms) { this.ms = ms } toMillis() { return this.ms } static now() { return new Timestamp(Date.now()) } }
export const serverTimestamp = () => Date.now(), doc = () => ({})
export const useAuthState = () => useState(auth.currentUser)
export class GoogleAuthProvider {}
export const signInWithPopup = async () => {}, signOut = async () => {}
let cloud = window.__cloud
const listeners = new Set()
const snapshot = () => ({ data: () => cloud && { ...structuredClone(cloud), savedAt: new Timestamp(cloud.savedAt) }, metadata: {} })
export const onSnapshot = (_reference, _options, listener) => {
  listeners.add(listener); queueMicrotask(() => listener(snapshot())); return () => listeners.delete(listener)
}
export const runTransaction = async (_store, callback) => {
  let upload
  const result = await callback({ get: async () => snapshot(), set: (_reference, value) => { upload = value } })
  if (upload) { cloud = structuredClone(upload); queueMicrotask(() => listeners.forEach(listener => listener(snapshot()))) }
  // The server has answered; only this tab's local step is left.
  await window.__beforeResponse?.()
  return result
}
window.__cloudCopy = { read: () => structuredClone(cloud), write: value => { cloud = value; listeners.forEach(listener => listener(snapshot())) } }
`
const server = await createServer({
  plugins: [{
    name: "synthetic-cloud", enforce: "pre",
    resolveId: id => id === "/test-cloud" ? "\0test-cloud" : undefined,
    load: id => id === "\0test-cloud" ? cloudStub : undefined,
    transform: (code, id) => id.endsWith("/src/firebase.ts") ? 'export { app, auth, firestore } from "/test-cloud"'
      : /\/src\/(googleWorkspace\.ts|components\/(GoogleScheduleSync|GoogleSyncToggle|Header)\.tsx)$/.test(id)
        ? code.replace(/"(firebase\/firestore|firebase\/auth|react-firebase-hooks\/auth)"/g, '"/test-cloud"') : undefined,
  }],
  cacheDir: `node_modules/.vite-test-concurrent-tabs-${engine}`,
  server: { host: "127.0.0.1", port: 0 },
})

const read = page => evaluateSaved(page, () => JSON.parse(localStorage.getItem("Dib It")))
const plan = (workspace, id = "first") => workspace.plans.find(item => item.id === id)
const groups = (workspace, id = "first") => plan(workspace, id).courses["2026a"].map(course => course.groups)
const checkbox = (page, id, group) => page.locator(`#course-${id}`).getByRole("checkbox", { name: `קבוצה ${group}`, exact: true })
const button = (page, name) => page.getByRole("button", { name, exact: true })
const notice = (page, text) => page.locator(".mantine-Notification-root").filter({ hasText: text })
const chosen = [["01", "02"], ["01"], ["01"]]
const untouched = [["01"], ["01"], ["01"]]

let browser
const openContext = async (options = {}) => {
  const { stored = initial, preferences = {}, locks = true } = options
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const errors = []
  await context.route("**/*", route => {
    const url = new URL(route.request().url())
    if (url.hostname === "127.0.0.1" && !url.pathname.startsWith("/data/")) return route.continue()
    const filename = url.pathname.split("/").pop()
    return route.fulfill({ json: filename === "info.json" ? { currentSemester: "2026a", semesters: { "2026a": {}, "2026b": {} } }
      : filename.startsWith("courses-") ? catalog : {} })
  })
  const tab = async ({ cloud, crashed = false, idle = true } = {}) => {
    const page = await context.newPage()
    page.on("pageerror", error => errors.push(error.message))
    await prepareAnnualFeed(page)
    await page.addInitScript(({ stored, preferences, locks, cloud, crashed }) => {
      if (!locks) Object.defineProperty(navigator, "locks", { value: undefined })
      if (cloud) window.__cloud = cloud
      if (!sessionStorage.getItem("seeded") && !localStorage.getItem("Dib It"))
        Object.entries({ "Dib It Fork Intro Seen": "true", "Dib It": JSON.stringify(stored), ...preferences })
          .forEach(([key, value]) => localStorage.setItem(key, value))
      sessionStorage.setItem("seeded", "true")
      // Firefox sometimes stops the page's script during pagehide when a tab closes.
      window.addEventListener("pagehide", event => { if (window.__cutPagehideShort) event.stopImmediatePropagation() })
      // Safari drops the storage events of a page that is in the Back button's cache.
      window.addEventListener("storage", event => { if (window.__inBackCache) event.stopImmediatePropagation() })
      // Hold a tab between reading the workspace and using what it read, as a slow device would.
      const getItem = Storage.prototype.getItem
      window.__crashed = crashed && !sessionStorage.getItem("recovered")
      Storage.prototype.getItem = function (key) {
        const value = getItem.call(this, key)
        if (key !== "Dib It") return value
        while (Date.now() < (window.__readUntil ?? 0)) { /* Another process continues meanwhile. */ }
        return window.__crashed ? "{broken" : value
      }
    }, { stored, preferences, locks, cloud, crashed })
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`)
    if (!crashed) {
      await page.locator("#schedule-container").waitFor()
      if (idle) await savesFinished(page)
    }
    return page
  }
  return { context, errors, tab }
}

/** A busy computer can deliver a click after the other tab has finished, which tests nothing: the scenario starts again. */
class MissedOverlap extends Error {}
const requireOverlap = lateness => {
  if (Math.max(...lateness) > 50) throw new MissedOverlap(`a click came ${Math.max(...lateness)} ms late`)
}
/** Click in both tabs at once; each finishes with the workspace it read only after its own delay. */
const overlap = async steps => {
  const start = Date.now() + 100
  requireOverlap(await Promise.all(steps.map(({ target, delay }) => target.evaluate((element, { start, delay }) => new Promise(resolve => {
    window.__readUntil = start + delay
    setTimeout(() => {
      while (Date.now() < start) { /* Same instant in both processes. */ }
      const late = Date.now() - start
      element.click()
      resolve(late)
    }, Math.max(0, start - Date.now() - 10))
  }), { start, delay }))))
  await steps.reduce((previous, { page }) => previous.then(() => savesFinished(page)), Promise.resolve())
}
const queuedSaves = page => page.evaluate(async lock =>
  (await navigator.locks.query()).pending.filter(item => item.name === lock).length, LOCK)
/** Stop every save, queue the given steps in a known order, then let them run. */
const inOrder = async (gate, steps) => {
  await gate.evaluate(lock => new Promise(held => {
    void navigator.locks.request(lock, () => new Promise(release => { window.__release = release; held() }))
  }), LOCK)
  await steps.reduce((previous, step, index) => previous.then(async () => {
    await step()
    const deadline = Date.now() + 5000
    while (await queuedSaves(gate) < index + 1) assert.ok(Date.now() < deadline, `step ${index + 1} reached the queue`)
  }), Promise.resolve())
  return async () => { await gate.evaluate(() => window.__release()); await savesFinished(gate) }
}
const openPlans = async page => {
  await button(page, "פעולות").click()
  await page.getByRole("menuitem", { name: "מערכות שעות", exact: true }).click()
  await page.locator("#schedule-selector").waitFor()
}
const openPlanForm = async (page, action, name) => {
  await openPlans(page)
  await button(page, action).click()
  await page.getByRole("textbox", { name: "שם מערכת השעות", exact: true }).fill(name)
}
const openRestore = async (page, backup) => {
  await button(page, "פעולות").click()
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("menuitem", { name: "שחזור מקובץ", exact: true }).click()
  await (await chooser).setFiles({ name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(backup)) })
  await button(page, "החלפת כל המערכות ושחזור").waitFor()
}
const reloaded = async pages => {
  await Promise.all(pages.map(page => page.reload()))
  await Promise.all(pages.map(page => page.locator("#schedule-container").waitFor()))
  const copies = await Promise.all(pages.map(read))
  copies.forEach(copy => assert.deepEqual(copy, copies[0], "both tabs read the same copy after reloading"))
  return copies[0]
}
const orders = [{ label: "first tab finishes first", delays: [80, 160] }, { label: "second tab finishes first", delays: [160, 80] }]

const scenarios = {
  "two edits": async () => {
    for (const { label, delays } of orders) {
      const { context, errors, tab } = await openContext()
      const pages = [await tab(), await tab()]
      await overlap(pages.map((page, index) => ({ page, target: checkbox(page, ids[index], "02"), delay: delays[index] })))
      assert.deepEqual(groups(await reloaded(pages)), [["01", "02"], ["01", "02"], ["01"]], `both edits survive when the ${label}`)
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  ...Object.fromEntries(Object.entries({
    create: { prepare: page => openPlanForm(page, "מערכת שעות חדשה", "Third plan"), target: page => button(page, "שמירה"),
      check: saved => { assert.equal(saved.plans.at(-1).name, "Third plan"); assert.equal(saved.activePlanId, saved.plans.at(-1).id) } },
    rename: { prepare: page => openPlanForm(page, "שינוי שם", "Renamed plan"), target: page => button(page, "שמירה"),
      check: saved => assert.equal(plan(saved).name, "Renamed plan") },
    switch: { prepare: async page => { await openPlans(page); await page.locator("#schedule-selector").click() },
      target: page => page.getByRole("option", { name: "Second plan", exact: true }), check: saved => assert.equal(saved.activePlanId, "second") },
  }).map(([name, { prepare, target, check }]) => [`edit and plan ${name}`, async () => {
    for (const { label, delays } of orders) {
      const { context, errors, tab } = await openContext()
      const pages = [await tab(), await tab()]
      await prepare(pages[1])
      await overlap([{ page: pages[0], target: checkbox(pages[0], ids[0], "02"), delay: delays[0] }, { page: pages[1], target: target(pages[1]), delay: delays[1] }])
      const saved = await reloaded(pages)
      assert.deepEqual(groups(saved), chosen, `the edit survives a simultaneous ${name} when the ${label}`)
      assert.deepEqual(groups(saved, "second"), [["02"]], "an edit never reaches the plan another tab opened")
      check(saved)
      assert.deepEqual(errors, [])
      await context.close()
    }
  }])),

  "edit and plan deletion": async () => {
    // Deleting the edited plan wins in either order, and a refused edit says so.
    for (const editFirst of [true, false]) {
      const { context, errors, tab } = await openContext()
      const [editing, deleting, gate] = [await tab(), await tab(), await tab()]
      await openPlans(deleting)
      await button(deleting, "מחיקת מערכת השעות").click()
      const steps = [() => checkbox(editing, ids[0], "02").click(),
        () => deleting.getByRole("dialog").last().getByRole("button", { name: "מחיקת מערכת השעות", exact: true }).click()]
      const run = await inOrder(gate, editFirst ? steps : steps.toReversed())
      await run()
      if (!editFirst) await notice(editing, "מערכת השעות נמחקה או הוחלפה בלשונית אחרת").waitFor()
      const saved = await reloaded([editing, deleting])
      assert.deepEqual(saved.plans.map(item => item.id), ["second"], "a simultaneous edit cannot bring a deleted plan back")
      assert.deepEqual(groups(saved, "second"), [["02"]])
      assert.equal(errors.length, editFirst ? 0 : 1)
      await context.close()
    }
  },

  "edit and restore": async () => {
    const backup = { ...initial, plans: [{ ...initial.plans[0], name: "Restored plan" }] }
    const { context, errors, tab } = await openContext()
    const pages = [await tab(), await tab()]
    await openRestore(pages[1], backup)
    // Restore finishes last, with an edit it has not reviewed.
    await overlap([{ page: pages[0], target: checkbox(pages[0], ids[0], "02"), delay: 80 },
      { page: pages[1], target: button(pages[1], "החלפת כל המערכות ושחזור"), delay: 160 }])
    assert.deepEqual(groups(await read(pages[0])), chosen, "a restore never silently replaces a simultaneous edit")
    await context.close()

    for (const editFirst of [true, false]) {
      const { context, tab } = await openContext()
      const [editing, restoring, gate] = [await tab(), await tab(), await tab()]
      await openRestore(restoring, backup)
      const steps = [() => checkbox(editing, ids[0], "02").click(), () => button(restoring, "החלפת כל המערכות ושחזור").click()]
      const run = await inOrder(gate, editFirst ? steps : steps.toReversed())
      assert.equal(await restoring.getByText("השחזור הושלם", { exact: true }).count(), 0, "success waits for the actual save")
      await run()
      if (editFirst) {
        await restoring.getByRole("alert").filter({ hasText: "המערכות השתנו מאז פתיחת השחזור" }).waitFor()
        assert.equal(await restoring.getByText("השחזור הושלם", { exact: true }).count(), 0)
      } else await restoring.getByText("השחזור הושלם", { exact: true }).waitFor()
      const saved = await reloaded([editing, restoring])
      assert.deepEqual(saved.plans.map(item => item.name), editFirst ? ["First plan", "Second plan"] : ["Restored plan"])
      assert.deepEqual(groups(saved), chosen)
      await context.close()
    }
    assert.deepEqual(errors, [])
  },

  "edit and reset": async () => {
    for (const editFirst of [true, false]) {
      const { context, tab } = await openContext()
      const editing = await tab(), resetting = await tab({ crashed: true })
      const confirm = button(resetting, "איפוס המערכות במכשיר")
      await confirm.waitFor()
      await resetting.evaluate(() => { window.__crashed = false; sessionStorage.setItem("recovered", "true"); window.confirm = () => true })
      const loaded = resetting.waitForEvent("load")
      const start = Date.now() + 100
      const click = (target, at, until) => target.evaluate((element, { at, until }) => new Promise(resolve => {
        window.__readUntil = until
        setTimeout(() => { const late = Date.now() - at; element.click(); resolve(late) }, Math.max(0, at - Date.now()))
      }), { at, until })
      // In the second order the edit has already read everything when the reset deletes it.
      requireOverlap(await Promise.all(editFirst
        ? [click(checkbox(editing, ids[0], "02"), start, 0), click(confirm, start + 100, 0)]
        : [click(checkbox(editing, ids[0], "02"), start, start + 200), click(confirm, start + 60, 0)]))
      await loaded
      await resetting.locator("#schedule-container").waitFor()
      await savesFinished(editing)
      const saved = await read(resetting)
      assert.deepEqual(saved?.plans.map(item => item.id) ?? [], [], "an edit made during a reset cannot bring the deleted schedules back")
      if (!editFirst) await notice(editing, "מערכת השעות נמחקה או הוחלפה בלשונית אחרת").waitFor()
      await context.close()
    }
  },

  "edit and cloud download": async () => {
    const remote = { ...initial, plans: [initial.plans[0], { ...initial.plans[1], name: "Renamed on another device" }] }
    const envelope = (workspace, revision) => ({ protocol: 2, revision, savedAt: revision, workspace })
    for (const { label, delays } of orders) {
      const { context, errors, tab } = await openContext({ preferences: { "Automatic Google Sync": "true" } })
      const [syncing, editing] = [await tab({ cloud: envelope(initial, 1) }), await tab()]
      const receipt = () => evaluateSaved(syncing, () => JSON.parse(localStorage.getItem("Dib It Sync") ?? "null"))
      while ((await receipt())?.revision !== 1) await syncing.waitForTimeout(20)
      // The response arrives together with the other tab's edit, which has already read the old copy.
      const start = Date.now() + 1000
      await syncing.evaluate(({ start, until, copy }) => {
        window.__beforeResponse = async () => {
          delete window.__beforeResponse
          window.__downloading = true
          await new Promise(resolve => setTimeout(resolve, start - Date.now()))
          window.__readUntil = until
        }
        window.__cloudCopy.write(copy)
      }, { start, until: start + delays[0], copy: envelope(remote, 2) })
      await checkbox(editing, ids[0], "02").evaluate((element, { start, until }) => new Promise(resolve => {
        window.__readUntil = until
        setTimeout(() => { element.click(); resolve() }, start - Date.now())
      }), { start, until: start + delays[1] })
      assert.equal(await syncing.evaluate(() => window.__downloading), true, "the edit really overlapped the response")
      const both = workspace => workspace.plans[1].name === "Renamed on another device" && JSON.stringify(groups(workspace)) === JSON.stringify(chosen)
      const deadline = Date.now() + 10000
      while (!both((await syncing.evaluate(() => window.__cloudCopy.read())).workspace) || !both(await read(syncing))) {
        assert.ok(Date.now() < deadline, `the edit and the cloud change both survive when the ${label}: ${JSON.stringify([await read(syncing), await syncing.evaluate(() => window.__cloudCopy.read())])}`)
        await syncing.waitForTimeout(50)
      }
      assert.deepEqual(errors, [])
      await context.close()
    }

    // An edit queued ahead of the download: skipping it must not be remembered or shown as synced.
    const { context, errors, tab } = await openContext({ preferences: { "Automatic Google Sync": "true" } })
    const [syncing, editing, gate] = [await tab({ cloud: envelope(initial, 1) }), await tab(), await tab()]
    await syncing.getByText("מעודכן בגוגל", { exact: true }).waitFor()
    await savesFinished(syncing)
    await syncing.evaluate(copy => {
      window.__beforeResponse = () => new Promise(resolve => { delete window.__beforeResponse; window.__respond = resolve })
      window.__cloudCopy.write(copy)
    }, envelope(remote, 2))
    await syncing.waitForFunction(() => window.__respond)
    const run = await inOrder(gate, [() => checkbox(editing, ids[0], "02").click(), () => syncing.evaluate(() => window.__respond())])
    assert.equal(await syncing.getByText("מעודכן בגוגל", { exact: true }).count(), 0, "a queued download is not reported as synced")
    assert.equal(await syncing.evaluate(() => JSON.parse(localStorage.getItem("Dib It Sync")).revision), 1)
    // Record each receipt the moment it is stored.
    await syncing.evaluate(() => {
      const setItem = Storage.prototype.setItem
      window.__receipts = []
      Storage.prototype.setItem = function (key, value) {
        if (key === "Dib It Sync") window.__receipts.push({ value: JSON.parse(value), workspace: JSON.parse(this.getItem("Dib It")) })
        return setItem.call(this, key, value)
      }
    })
    await run()
    await syncing.waitForFunction(() => window.__cloudCopy.read().revision === 3)
    await syncing.getByText("מעודכן בגוגל", { exact: true }).waitFor()
    const saved = await read(syncing)
    assert.deepEqual(groups(saved), chosen)
    assert.equal(saved.plans[1].name, "Renamed on another device")
    assert.equal((await syncing.evaluate(() => window.__receipts)).some(item => item.value.revision === 2), false,
      "the skipped download never became the shared baseline")
    assert.deepEqual(errors, [])
    await context.close()
  },

  "failed save": async () => {
    const { context, errors, tab } = await openContext()
    const [failing, working, gate] = [await tab(), await tab(), await tab()]
    await failing.evaluate(() => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === "Dib It") throw new DOMException("Concurrent tabs: quota exceeded", "QuotaExceededError")
        return setItem.call(this, key, value)
      }
      window.__restoreStorage = () => { Storage.prototype.setItem = setItem }
    })
    const run = await inOrder(gate, [() => checkbox(failing, ids[0], "02").click(), () => checkbox(working, ids[1], "02").click()])
    assert.equal(await checkbox(failing, ids[0], "02").isChecked(), true, "a waiting edit is already shown")
    await run()
    await notice(failing, "השינוי לא נשמר").waitFor()
    await failing.waitForFunction(ids => !document.querySelectorAll(`#course-${ids[0]} input[type=checkbox]`)[1].checked
      && document.querySelectorAll(`#course-${ids[1]} input[type=checkbox]`)[1].checked, ids)
    assert.deepEqual(groups(await read(working)), [["01"], ["01", "02"], ["01"]], "a failed save neither blocks nor changes the other tab's")
    await failing.evaluate(() => window.__restoreStorage())
    await checkbox(failing, ids[0], "02").click()
    assert.deepEqual(groups(await reloaded([failing, working])), [["01", "02"], ["01", "02"], ["01"]], "saving works again after the failure")
    assert.deepEqual(errors.filter(message => !message.includes("Concurrent tabs: quota exceeded")), [])
    assert.equal(errors.length, 1)
    await context.close()
  },

  "controls while another tab is saving": async () => {
    const { context, errors, tab } = await openContext()
    const [page, gate] = [await tab(), await tab()]
    const color = page.locator(`#course-${ids[1]}`).getByRole("textbox")
    const run = await inOrder(gate, [async () => {
      // Two clicks on one checkbox in one task, then an ordinary click and typing, all before any save.
      await page.evaluate(id => { const input = document.querySelectorAll(`#course-${id} input[type=checkbox]`)[1]; input.click(); input.click() }, ids[2])
      await checkbox(page, ids[0], "02").click()
      await color.click()
      await color.press("ControlOrMeta+a")
      await color.pressSequentially("#123456")
      await page.locator(`#course-${ids[1]}`).getByRole("button", { name: "הזזת הקורס למעלה", exact: true }).click()
    }])
    assert.equal(await checkbox(page, ids[0], "02").isChecked(), true, "a checkbox responds before its save")
    assert.equal(await checkbox(page, ids[2], "02").isChecked(), false, "the second click saw the first")
    assert.equal(await color.inputValue(), "#123456", "typing keeps every character in order")
    assert.deepEqual(groups(await gate.evaluate(() => JSON.parse(localStorage.getItem("Dib It")))), untouched, "nothing was stored yet")
    await run()
    const saved = plan(await reloaded([page, gate])).courses["2026a"]
    assert.deepEqual(saved.map(course => course.id), [ids[1], ids[0], ids[2]], "edits are stored in the order they were made")
    assert.deepEqual(saved.map(course => course.groups), [["01"], ["01", "02"], ["01"]])
    assert.equal(saved[0].color, "#123456")

    await openPlanForm(page, "מערכת שעות חדשה", "Only once")
    const create = await inOrder(gate, [() => page.evaluate(() => {
      const submit = [...document.querySelectorAll("form button[type=submit]")].find(item => item.textContent === "שמירה")
      submit.click(); submit.click()
      // A third click lands after the save, while the dialog is still closing.
      void navigator.locks.request("Dib It workspace", () => {}).then(() => setTimeout(() => submit.click(), 20))
    })])
    assert.equal(await page.getByRole("textbox", { name: "שם מערכת השעות", exact: true }).count(), 1, "the form stays open until the plan is saved")
    await create()
    await page.getByRole("dialog").waitFor({ state: "hidden" })
    assert.deepEqual((await read(page)).plans.map(item => item.name), ["First plan", "Second plan", "Only once"])
    assert.deepEqual(errors, [])
    await context.close()
  },

  "closing the page before its save": async () => {
    for (const leave of ["reload", "close", "close with pagehide cut short"]) {
      const { context, errors, tab } = await openContext()
      const [page, gate] = [await tab(), await tab()]
      if (leave.endsWith("cut short")) await page.evaluate(() => { window.__cutPagehideShort = true })
      await inOrder(gate, [async () => { await checkbox(page, ids[0], "02").click(); await checkbox(page, ids[1], "02").click() }])
      if (leave === "reload") await page.reload()
      else await page.close({ runBeforeUnload: true })
      await gate.waitForFunction(() => JSON.parse(localStorage.getItem("Dib It")).plans[0].courses["2026a"][1].groups.length === 2)
      await gate.evaluate(() => window.__release())
      assert.deepEqual(groups(await reloaded([gate])), [["01", "02"], ["01", "02"], ["01"]], `edits made just before ${leave} are stored exactly once`)
      assert.deepEqual(errors, [])
      await context.close()
    }
  },

  "a page that stays open after it began to leave": async () => {
    const { context, errors, tab } = await openContext()
    const [page, gate] = [await tab(), await tab()]
    // An answer without a page leaves this one open after beforeunload, as a stopped load or a file link does.
    await context.route("**/no-page", route => route.fulfill({ status: 204 }))
    const run = await inOrder(gate, [() => checkbox(page, ids[0], "02").click()])
    await page.evaluate(() => { location.href = "/no-page" })
    await gate.waitForFunction(() => JSON.parse(localStorage.getItem("Dib It")).plans[0].courses["2026a"][0].groups.length === 2)
    await run()
    await savesFinished(page)
    const announced = await gate.evaluate(async () => (await navigator.locks.query()).held.map(item => item.name))
    assert.ok(announced.includes("Dib It workspace revision 1"), "the next tab is told to wait for the edit stored while leaving")
    await checkbox(page, ids[1], "02").click()
    assert.deepEqual(groups(await reloaded([page, gate])), [["01", "02"], ["01", "02"], ["01"]], "the page keeps saving, each edit once")
    assert.deepEqual(errors, [])
    await context.close()
  },

  "a page restored by the Back button": async () => {
    // The missed events and the return are simulated, so this checks every engine in the same way.
    const { context, errors, tab } = await openContext()
    const [page, other] = [await tab(), await tab()]
    await page.evaluate(() => { window.__inBackCache = true })
    await checkbox(other, ids[0], "02").click()
    await savesFinished(other)
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("Dib It")).plans[0].courses["2026a"][0].groups.length === 2)
    await page.waitForTimeout(100)
    assert.equal(await checkbox(page, ids[0], "02").isChecked(), false, "the page missed the other tab's edit")
    await page.evaluate(() => {
      window.__inBackCache = false
      window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }))
    })
    await page.waitForFunction(id => document.querySelectorAll(`#course-${id} input[type=checkbox]`)[1].checked, ids[0], { timeout: 5000 })
    await checkbox(page, ids[1], "02").click()
    assert.deepEqual(groups(await reloaded([page, other])), [["01", "02"], ["01", "02"], ["01"]])
    assert.deepEqual(errors, [])
    await context.close()
  },

  "a tab that never finishes saving": async () => {
    const { context, tab } = await openContext()
    await context.clock.install()
    const [page, gate] = [await tab(), await tab()]
    // Freeze time before the click. The other tab holds a real Web Lock throughout.
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)))
    const run = await inOrder(gate, [() => checkbox(page, ids[0], "02").click()])
    const blocked = notice(page, "לשונית אחרת של Dib It מעכבת את השמירה")
    await page.clock.fastForward(9999)
    assert.equal(await queuedSaves(gate), 1, "the save is still queued just before ten seconds")
    assert.equal(await checkbox(page, ids[0], "02").isChecked(), true, "the pending edit is still shown")
    assert.equal(await blocked.count(), 0)
    await page.clock.fastForward(1)
    await blocked.waitFor({ timeout: 3000 })
    await page.clock.resume()
    assert.equal(await checkbox(page, ids[0], "02").isChecked(), false, "an edit that was not saved is not left on screen")
    await run()
    assert.deepEqual(groups(await read(page)), untouched, "a refused edit is not saved later")
    await checkbox(page, ids[0], "02").click()
    assert.deepEqual(groups(await read(page)), chosen)
    await context.close()
  },

  "opening a page while another tab never finishes saving": async () => {
    const { context, errors, tab } = await openContext()
    await context.clock.install()
    const gate = await tab()
    await gate.evaluate(lock => new Promise(held => { void navigator.locks.request(lock, () => new Promise(() => held())) }), LOCK)
    const page = await tab({ idle: false })
    // The other semester and the annual feed can finish loading after the schedule appears.
    const catalogs = await page.evaluateHandle(() => import("/src/catalogData.ts"))
    await page.waitForFunction(data => data.getSemesterCatalogs()["2026b"] && !data.isAnnualFeedLoading(),
      catalogs, { timeout: 5000 })
    assert.equal(await queuedSaves(gate), 0, "opening the schedule did not queue a save")
    // Longer than the time after which a waiting save gives up.
    await page.clock.fastForward(12000)
    assert.equal(await page.locator("#schedule-container").count(), 1, "the loaded schedule stays on screen")
    assert.equal(await page.locator(".mantine-Notification-root").count(), 0, "nothing was edited, so no failed save is reported")
    assert.deepEqual(errors, [])
    await context.close()
  },

  "a lock granted before the previous save is visible": async () => {
    // Browsers deliver the lock and the stored data separately. Announce a save whose data, made
    // before this edit, arrives here only after the edit already holds the lock.
    const { context, errors, tab } = await openContext()
    const [page, other] = [await tab(), await tab()]
    await other.evaluate(() => new Promise(held => {
      void navigator.locks.request("Dib It workspace revision 1000", { mode: "shared" }, () => new Promise(() => held()))
    }))
    const late = { ...initial, plans: initial.plans.map(item => item.id !== "first" ? item : { ...item,
      courses: { "2026a": item.courses["2026a"].map(course => course.id === ids[1] ? { ...course, groups: ["01", "02"] } : course) } }) }
    await checkbox(page, ids[0], "02").click()
    await page.waitForTimeout(100)
    await other.evaluate(late => {
      localStorage.setItem("Dib It", JSON.stringify(late))
      localStorage.setItem("Dib It Revision", "1000")
    }, late)
    assert.deepEqual(groups(await reloaded([page, other])), [["01", "02"], ["01", "02"], ["01"]], "the edit is applied to the late data, not over it")
    assert.deepEqual(errors, [])
    await context.close()
  },

  "without Web Locks": async () => {
    const { context, errors, tab } = await openContext({ locks: false })
    const pages = [await tab(), await tab()]
    // Uncoordinated saves stay synchronous: the click handler itself stores the edit.
    const stored = await checkbox(pages[0], ids[0], "02").evaluate(element => { element.click(); return JSON.parse(localStorage.getItem("Dib It")) })
    assert.deepEqual(groups(stored), chosen)
    await pages[1].waitForFunction(id => document.querySelectorAll(`#course-${id} input[type=checkbox]`)[1].checked, ids[0])
    await checkbox(pages[1], ids[1], "02").click()
    await openPlanForm(pages[1], "שינוי שם", "Renamed plan")
    await button(pages[1], "שמירה").click()
    await pages[1].getByRole("dialog").waitFor({ state: "hidden" })
    await openRestore(pages[1], { ...initial, plans: [{ ...plan(await read(pages[1])), name: "Restored plan" }] })
    await button(pages[1], "החלפת כל המערכות ושחזור").click()
    await pages[1].getByText("השחזור הושלם", { exact: true }).waitFor()
    const saved = await reloaded(pages)
    assert.deepEqual(saved.plans.map(item => item.name), ["Restored plan"])
    assert.deepEqual(groups(saved), [["01", "02"], ["01", "02"], ["01"]], "one-after-another edits still combine")
    assert.equal(await pages[0].evaluate(() => localStorage.getItem("Dib It Revision")), null)
    assert.deepEqual(errors, [])
    await context.close()
  },

  "uncontrolled simultaneous clicks": async () => {
    const trials = 60
    const { context, errors, tab } = await openContext()
    const pages = [await tab(), await tab()]
    const trial = async (index, lost) => {
      if (index === trials) return lost
      const adding = index % 2 === 0
      const start = Date.now() + 25
      await Promise.all(pages.map((page, tabIndex) => checkbox(page, ids[tabIndex], "02").evaluate((element, start) => new Promise(resolve => {
        setTimeout(() => { while (Date.now() < start) { /* Same instant. */ } element.click(); resolve() }, Math.max(0, start - Date.now() - 5))
      }), start)))
      await savesFinished(pages[0])
      await Promise.all(pages.map(page => page.waitForFunction(({ ids, adding }) => ids.slice(0, 2).every(id =>
        document.querySelectorAll(`#course-${id} input[type=checkbox]`)[1].checked === adding), { ids, adding }, { timeout: 3000 }))).catch(() => {})
      const expected = JSON.stringify(adding ? [["01", "02"], ["01", "02"], ["01"]] : untouched)
      return trial(index + 1, lost + ((await Promise.all(pages.map(read))).every(saved => JSON.stringify(groups(saved)) === expected) ? 0 : 1))
    }
    assert.equal(await trial(0, 0), 0, `no edit is lost in ${trials} simultaneous trials`)
    await reloaded(pages)
    assert.deepEqual(errors, [])
    await context.close()
  },
}

const attempt = (run, retries = 5) => run().catch(error => {
  if (!(error instanceof MissedOverlap) || retries === 0) throw error
  return attempt(run, retries - 1)
})
const failures = []
try {
  await server.listen()
  browser = await ({ chromium, firefox, webkit })[engine].launch()
  const remaining = Object.entries(scenarios).filter(([name]) => !process.env.DIBIT_SCENARIO || name === process.env.DIBIT_SCENARIO).values()
  const worker = async () => {
    for (const [name, run] of remaining) {
      const started = Date.now()
      try { await attempt(run); console.log(`PASS ${engine}: ${name} (${Date.now() - started} ms)`) }
      catch (error) { failures.push(name); console.error(`FAIL ${engine}: ${name} — ${error.message}`) }
    }
  }
  // Each scenario has its own browser storage and lock, so a few can run side by side.
  await Promise.all([worker(), worker(), worker()])
} finally {
  await browser?.close()
  await server.close()
}
if (failures.length) process.exitCode = 1
