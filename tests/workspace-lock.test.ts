import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { inWorkspaceLock, WorkspaceSaveError } from "../src/workspaceLock"
import { getDisplayedWorkspace, getWorkspace, replaceWorkspace, saveEdit, type DibIt } from "../src/models"
import { addPlan, normalizePlans } from "../src/plans"

type Request = { name: string; mode: string; run: () => Promise<unknown> }
/** One origin's lock manager: first come, first served, with shared and exclusive requests. */
const lockManager = () => {
  const state = { held: [] as Request[], pending: [] as Request[] }
  const grant = () => {
    const next = state.pending.find((request, index) =>
      !state.pending.slice(0, index).some(item => item.name === request.name) &&
      !state.held.some(item => item.name === request.name && (item.mode === "exclusive" || request.mode === "exclusive")))
    if (!next) return
    state.pending = state.pending.filter(item => item !== next)
    state.held = [...state.held, next]
    void next.run().finally(() => { state.held = state.held.filter(item => item !== next); grant() })
    grant()
  }
  const request = (name: string, ...rest: unknown[]) => new Promise((resolve, reject) => {
    const callback = rest.at(-1) as () => unknown
    const { mode = "exclusive", signal } = (rest.length > 1 ? rest[0] : {}) as { mode?: string; signal?: AbortSignal }
    const entry: Request = { name, mode, run: async () => {
      try { resolve(await callback()) } catch (error) { reject(error as Error) }
    } }
    signal?.addEventListener("abort", () => {
      if (!state.pending.includes(entry)) return
      state.pending = state.pending.filter(item => item !== entry)
      reject(new DOMException("Aborted", "AbortError"))
    })
    state.pending = [...state.pending, entry]
    queueMicrotask(grant)
  })
  return { request, query: () => Promise.resolve({ held: state.held, pending: state.pending }) }
}

const names = ["localStorage", "window", "StorageEvent", "navigator"] as const
const original = names.map(name => Object.getOwnPropertyDescriptor(globalThis, name))
let data: Map<string, string>
let failing: string | undefined
let locks: ReturnType<typeof lockManager> | undefined
let saveErrors: string[]
const initial = normalizePlans({ semester: "2026a", courses: { "2026a": [{ id: "one", groups: ["01"] }] } })
const revision = () => data.get("Dib It Revision")
const hold = async () => {
  let release = () => {}
  await new Promise<void>(held => {
    void locks!.request("Dib It workspace", () => new Promise<void>(done => { release = done; held() }))
  })
  return () => release()
}

beforeEach(() => {
  data = new Map([["Dib It", JSON.stringify(initial)]])
  failing = undefined
  saveErrors = []
  locks = lockManager()
  Object.defineProperties(globalThis, {
    navigator: { configurable: true, value: { get locks() { return locks } } },
    localStorage: { configurable: true, value: {
      get length() { return data.size }, key: (index: number) => [...data.keys()][index] ?? null,
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { if (key === failing) throw new Error("Quota"); data.set(key, value) },
      removeItem: (key: string) => { data.delete(key) },
    } },
    window: { configurable: true, value: { dispatchEvent: (event: Event) => {
      if (event.type === "workspace-save-error") saveErrors = [...saveErrors, (event as CustomEvent<string>).detail]
    } } },
    StorageEvent: { configurable: true, value: class extends Event {} },
  })
})
afterEach(() => names.forEach((name, index) => {
  const descriptor = original[index]
  if (descriptor) Object.defineProperty(globalThis, name, descriptor)
  else Reflect.deleteProperty(globalThis, name)
}))

describe("workspace lock", () => {
  test("steps run whole and in the order they were requested, and return their own result", async () => {
    const release = await hold()
    let log: string[] = []
    const steps = [1, 2, 3].map(step => inWorkspaceLock(() => { log = [...log, `step ${step}`]; return step }))
    await Bun.sleep(5)
    expect(log).toEqual([])
    release()
    expect(await Promise.all(steps)).toEqual([1, 2, 3])
    expect(log).toEqual(["step 1", "step 2", "step 3"])
  })

  test("only a step that changes stored data announces a new revision", async () => {
    await inWorkspaceLock(() => localStorage.getItem("Dib It"))
    expect(revision()).toBeUndefined()
    await inWorkspaceLock(() => localStorage.setItem("Dib It", "changed"))
    expect(revision()).toBe("1")
    await inWorkspaceLock(() => localStorage.setItem("Dib It Sync", "receipt"))
    expect(revision()).toBe("2")
    expect((await locks!.query()).held.some(item => item.name === "Dib It workspace revision 2")).toBe(true)
  })

  test("a step waits until the announced revision is visible here, but not forever", async () => {
    void locks!.request("Dib It workspace revision 7", { mode: "shared" }, () => new Promise(() => {}))
    const seen = inWorkspaceLock(() => localStorage.getItem("Dib It"))
    await Bun.sleep(20)
    data.set("Dib It", "late data")
    data.set("Dib It Revision", "7")
    expect(await seen).toBe("late data")

    data.delete("Dib It Revision")
    const started = performance.now()
    await inWorkspaceLock(() => localStorage.setItem("Dib It", "after cleared site data"))
    expect(performance.now() - started).toBeGreaterThan(900)
    expect(revision()).toBe("8")
  })

  test("a failing step rejects with its own error and releases the lock", async () => {
    await expect(inWorkspaceLock(() => { throw new Error("own error") })).rejects.toThrow("own error")
    expect(await inWorkspaceLock(() => "next")).toBe("next")
  })

  test("only another tab's turn counts as a delay, not this tab's own queue", async () => {
    const setTimer = globalThis.setTimeout, readClock = performance.now.bind(performance)
    const start = readClock()
    let elapsed = 0
    let timers: { at: number; run: () => void }[] = []
    const advance = async (to: number) => {
      elapsed = to
      const due = timers.filter(timer => timer.at <= to)
      timers = timers.filter(timer => timer.at > to)
      due.forEach(timer => timer.run())
      await new Promise(resolve => setTimer(resolve, 5))
    }
    performance.now = () => start + elapsed
    globalThis.setTimeout = ((run: () => void, delay: number) => { timers = [...timers, { at: elapsed + delay, run }] }) as unknown as typeof setTimeout
    try {
      const release = await hold()
      const first = inWorkspaceLock(() => "first")
      const holdingAgain = hold()
      let outcome: unknown = "waiting"
      void inWorkspaceLock(() => "second").catch((error: unknown) => { outcome = error })
      await advance(9000)
      release()
      expect(await first).toBe("first")
      await holdingAgain
      await advance(10000)
      expect(outcome).toBe("waiting")
      await advance(19001)
      expect(outcome).toBeInstanceOf(WorkspaceSaveError)
    } finally {
      performance.now = readClock
      globalThis.setTimeout = setTimer
    }
  })

  test("without Web Locks a step runs immediately and announces nothing", async () => {
    locks = undefined
    const saving = inWorkspaceLock(() => { localStorage.setItem("Dib It", "changed"); return "done" })
    expect(data.get("Dib It")).toBe("changed")
    expect(await saving).toBe("done")
    expect(revision()).toBeUndefined()
  })
})

describe("edits waiting for the lock", () => {
  const addGroup = (id: string) => (current: DibIt): DibIt => ({
    ...current, courses: { ...current.courses, "2026a": (current.courses?.["2026a"] ?? []).map(course =>
      ({ ...course, groups: [...course.groups ?? [], id] })) },
  })
  const shownGroups = () => getDisplayedWorkspace().plans[0]!.courses!["2026a"]![0]!.groups
  const storedGroups = () => getWorkspace().plans[0]!.courses!["2026a"]![0]!.groups

  test("an edit is displayed at once, stored once, and applied to another tab's newer copy", async () => {
    const release = await hold()
    const saving = [saveEdit(addGroup("02")), saveEdit(addGroup("03"))]
    expect(shownGroups()).toEqual(["01", "02", "03"])
    expect(storedGroups()).toEqual(["01"])
    data.set("Dib It", JSON.stringify({ ...initial, theme: "google" }))
    release()
    await Promise.all(saving)
    expect(storedGroups()).toEqual(["01", "02", "03"])
    expect(shownGroups()).toEqual(["01", "02", "03"])
    expect(getWorkspace().theme).toBe("google")
  })

  test("an accepted edit stays with its plan after another tab opens a different one", async () => {
    const release = await hold()
    const saving = saveEdit(current => ({ ...current, school: "Edited" }), "default")
    const other = addPlan(initial, "Other")
    data.set("Dib It", JSON.stringify(other))
    release()
    await saving
    expect(getWorkspace().plans.map(plan => plan.school)).toEqual(["Edited", undefined])
    expect(getWorkspace().activePlanId).toBe(other.activePlanId)
    // A control that is already stale when used is still ignored without running.
    await saveEdit(() => { throw new Error("must not run") }, "default")
    expect(saveErrors).toEqual([])
  })

  test("a deleted plan, a failed write and a failing edit are reported and leave nothing displayed", async () => {
    const release = await hold()
    const removed = saveEdit(current => ({ ...current, school: "Edited" }), "default")
    const { plans: [, other], ...rest } = addPlan(initial, "Other")
    data.set("Dib It", JSON.stringify({ ...rest, plans: [other] }))
    release()
    await expect(removed).rejects.toBeInstanceOf(WorkspaceSaveError)
    expect(getDisplayedWorkspace()).toEqual(getWorkspace())
    expect(saveErrors).toHaveLength(1)
    expect(saveErrors[0]).toContain("נמחקה")

    failing = "Dib It"
    const before = data.get("Dib It")
    await expect(saveEdit(current => ({ ...current, school: "Unsaved" }))).rejects.toThrow("Quota")
    await expect(saveEdit(() => { throw new Error("edit failed") })).rejects.toThrow("edit failed")
    expect(data.get("Dib It")).toBe(before)
    expect(getDisplayedWorkspace()).toEqual(getWorkspace())
    expect(saveErrors).toHaveLength(3)
  })

  test("a replacement decides inside the lock whether it still applies", async () => {
    const release = await hold()
    let applied: boolean | undefined
    const replacing = replaceWorkspace(() => getWorkspace().theme === "google" ? undefined : { ...initial, theme: "apple" })
      .then(value => { applied = value })
    data.set("Dib It", JSON.stringify({ ...initial, theme: "google" }))
    await Bun.sleep(5)
    expect(applied).toBeUndefined()
    release()
    await replacing
    expect(applied).toBe(false)
    expect(getWorkspace().theme).toBe("google")
  })
})
