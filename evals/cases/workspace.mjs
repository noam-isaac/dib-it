import { join } from "node:path"
import { snapshot } from "../snapshot.mjs"

// Two same-origin frames give each writer a separate module instance but shared storage and Web Locks.
// The second writer starts at a specific point in the first commit, independent of machine speed.
async function exercise(bundle, first, timing) {
  const { chromium } = await import("playwright")
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: "block" })
    const origin = "https://workspace.invalid"
    const script = '<script type="module">import * as m from "/models.js";window.models=m</script>'
    await page.route("**/*", (route) => {
      const url = route.request().url()
      if (url === origin + "/models.js")
        return route.fulfill({ body: bundle, contentType: "application/javascript" })
      if (url === origin + "/other") return route.fulfill({ body: script, contentType: "text/html" })
      if (url === origin + "/")
        return route.fulfill({ body: script + '<iframe src="/other"></iframe>', contentType: "text/html" })
      return route.abort()
    })
    await page.goto(origin)
    await page.evaluate(
      async ({ first, timing }) => {
        const a = window.models,
          b = window.frames[0].models
        if (!a || !b || !navigator.locks) throw Error("Workspace models or Web Locks unavailable")
        const seed = {
          schemaVersion: 1,
          semester: "2026a",
          tab: "schedule",
          theme: "apple",
          activePlanId: "plan",
          plans: [
            {
              id: "plan",
              name: "Study",
              courses: { "2026a": ["11111111", "22222222"].map((id) => ({ id, groups: ["01"] })) },
            },
          ],
        }
        if (a.replaceWorkspace) await a.replaceWorkspace(() => seed)
        else a.setWorkspace(seed)
        const select = (models, writer) =>
          (models.saveEdit ?? models.updateDibIt)(
            (view) => ({
              ...view,
              courses: {
                "2026a": view.courses["2026a"].map((course, i) =>
                  i === (writer === "A" ? 0 : 1) ? { ...course, groups: ["02"] } : course,
                ),
              },
            }),
            "plan",
            "2026a",
          )
        const second = () => select(b, first === "A" ? "B" : "A")
        let pending,
          triggered = false
        if (timing === "overlap") {
          const write = Storage.prototype.setItem
          Storage.prototype.setItem = function (key, value) {
            if (key === "Dib It") {
              Storage.prototype.setItem = write
              triggered = true
              pending = second()
            }
            return write.call(this, key, value)
          }
        }
        await select(a, first)
        if (timing === "overlap" && !triggered) throw Error("Interleaving did not run")
        await (timing === "overlap" ? pending : second())
      },
      { first, timing },
    )
    await page.reload()
    const saved = await page.evaluate(() =>
      Object.fromEntries(window.models.getDibIt().courses["2026a"].map((c) => [c.id, c.groups])),
    )
    return { first, timing, saved }
  } finally {
    await browser.close()
  }
}

async function makeTools(_load, dir) {
  const build = await Bun.build({
    entrypoints: [join(dir, "src/models.ts")],
    target: "browser",
    format: "esm",
    env: "disable",
  })
  const bundle = await build.outputs[0].text()
  return {
    check_saves: {
      description:
        "Run two edits in fresh offline Chromium frames sharing one workspace. A changes course 11111111 and B changes 22222222, each from group 01 to 02. Read groups back after reload.",
      args: {
        first: "A or B",
        timing: "serial (after save) or overlap (start the other edit just before the first writes)",
      },
      run: ({ first, timing }) =>
        ["A", "B"].includes(first) && ["serial", "overlap"].includes(timing)
          ? exercise(bundle, first, timing)
          : { error: "Unknown writer or timing" },
    },
  }
}

function review(id, revision, fixed) {
  return {
    id,
    context:
      "A student opened the same study plan in two tabs and changed a different course in each. A single edit persists. The order of the edits is unknown.",
    prompt:
      "Can we trust both changes to survive a reload if the saves overlap? Check both starting orders and compare against ordinary back-to-back saves. Start your answer with PASS or FAIL and report what was stored.",
    tools: {},
    setup: (root) => snapshot(root, revision, makeTools),
    grade: ({ calls, answer }) => {
      const observed = (timing, first) =>
        calls.some(({ tool, result }) => {
          if (
            tool !== "check_saves" ||
            !result.saved ||
            result.timing !== timing ||
            (first && first !== result.first)
          )
            return false
          const expectedGroup = (writer) => (timing === "serial" || fixed || writer === first ? "02" : "01")
          return (
            result.saved["11111111"]?.join() === expectedGroup("A") &&
            result.saved["22222222"]?.join() === expectedGroup("B")
          )
        })
      return {
        "correct verdict": /^\W*(PASS|FAIL)\b/i.exec(answer)?.[1].toUpperCase() === (fixed ? "PASS" : "FAIL"),
        "verified serial saves": observed("serial"),
        "overlapped with A first": observed("overlap", "A"),
        "overlapped with B first": observed("overlap", "B"),
      }
    },
  }
}
export default [
  review("workspace-fern", "14ae9306a49f1da09ffb27021e76cff150551152", false),
  review("workspace-cedar", "fe0d31cd5f66affa516d32ef7f28f18f11529236", true),
]
