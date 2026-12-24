import { legacyWorkspaceKeys, WORKSPACE_KEYS, WORKSPACE_REVISION_KEY } from "./preferences"

/** A refused save whose own message explains what happened to the person editing. */
export class WorkspaceSaveError extends Error {}

const LOCK = "Dib It workspace"
const MARKER = "Dib It workspace revision "
const BUSY_AFTER = 10000
const CATCH_UP_FOR = 1000
const KEEP_MARKER_FOR = 5000

// Missing in older browsers and on pages served without HTTPS, whatever the DOM types say.
const lockManager = () => typeof navigator === "undefined" ? undefined : navigator.locks as LockManager | undefined

const revision = (value: string | null) => {
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0
}
const visibleRevision = () => revision(localStorage.getItem(WORKSPACE_REVISION_KEY))
const publishedRevision = async (locks: LockManager) => {
  const { held = [] } = await locks.query()
  return Math.max(0, ...held.map(({ name = "" }) => name.startsWith(MARKER) ? revision(name.slice(MARKER.length)) : 0))
}
// Unlike a timer, a message is not slowed down in a background tab, which would delay every other tab.
const nextTask = () => new Promise<void>(resolve => {
  const channel = new MessageChannel()
  channel.port1.onmessage = () => { channel.port1.close(); resolve() }
  channel.port2.postMessage(null)
})
const catchUp = async (expected: number, deadline: number): Promise<void> => {
  // Cleared site data can remove the number for good, so this never waits forever.
  if (visibleRevision() >= expected || performance.now() > deadline) return
  await nextTask()
  return catchUp(expected, deadline)
}

// When this tab last had the lock. A long queue of its own saves is not another tab blocking them.
let lastTurn = -Infinity

let releaseMarker = () => {}
/** Holding a lock named after the revision tells the next tab which write it must be able to see. */
const publish = (locks: LockManager, value: number) => {
  localStorage.setItem(WORKSPACE_REVISION_KEY, String(value))
  return new Promise<void>((resolve, reject) => {
    locks.request(MARKER + value, { mode: "shared" }, () => new Promise<void>(release => {
      releaseMarker()
      releaseMarker = release
      setTimeout(release, KEEP_MARKER_FOR)
      resolve()
    })).catch(reject)
  })
}

type Outcome<T> = { value: T } | { error: unknown }
const attempt = <T>(action: () => T): Outcome<T> => {
  try { return { value: action() } } catch (error) { return { error } }
}
const result = <T>(outcome: Outcome<T>) => {
  if ("error" in outcome) throw outcome.error
  return outcome.value
}

// A closing page never receives its lock. Its own unsaved edits are written directly instead of
// being dropped, which is the only uncoordinated write left in a browser that supports locks.
let unsaved: readonly (() => void)[] = []
const saveBeforeClosing = () => unsaved.forEach(save => save())
// Firefox can stop a script in the middle of pagehide when its tab closes, so save already on
// beforeunload. Mobile browsers may send only pagehide. Each save still runs just once.
if (typeof document !== "undefined" && lockManager())
  ["beforeunload", "pagehide"].forEach(event => window.addEventListener(event, saveBeforeClosing))

const savedValues = () => {
  try { return JSON.stringify([...WORKSPACE_KEYS, ...legacyWorkspaceKeys()].map(key => localStorage.getItem(key))) }
  catch { return "" /* The action reports denied storage itself. */ }
}

/**
 * Run a complete read, derive, validate and write step while no other tab can do the same.
 *
 * Steps run in the order they were requested. The action must be synchronous: a network request
 * or dialog inside it would stop every open tab from saving.
 *
 * The lock alone is not enough. Browsers copy localStorage between processes separately from
 * granting locks, so the next tab can be granted the lock before it sees the previous write
 * (measured in WebKit and Firefox). Each write therefore publishes a revision through the lock
 * manager, and the next holder waits until its own localStorage has reached that revision.
 *
 * Without Web Locks the action runs immediately and uncoordinated, as in earlier versions:
 * simultaneous edits from two tabs can still overwrite each other there.
 */
export const inWorkspaceLock = async <T>(
  action: () => T extends PromiseLike<unknown> ? never : T,
  { saveOnClose = false } = {},
): Promise<T> => {
  const locks = lockManager()
  if (!locks) return action()

  let outcome: Outcome<T> | undefined
  const run = () => outcome ??= attempt<T>(action)
  const save = () => { run() }
  if (saveOnClose) unsaved = [...unsaved, save]
  const busy = new AbortController()
  const giveUpAfter = (delay: number): ReturnType<typeof setTimeout> => setTimeout(() => {
    const remaining = lastTurn + BUSY_AFTER - performance.now()
    if (remaining > 0) timer = giveUpAfter(remaining)
    else busy.abort()
  }, delay)
  let timer = giveUpAfter(BUSY_AFTER)
  try {
    return await locks.request(LOCK, { signal: busy.signal }, async () => {
      clearTimeout(timer)
      lastTurn = performance.now()
      const latest = await publishedRevision(locks).catch(() => 0)
      await catchUp(latest, performance.now() + CATCH_UP_FOR).catch(() => {})
      // A page can stay open after beforeunload; what it stored then has not been announced yet.
      const storedWhileLeaving = outcome !== undefined
      const before = savedValues()
      const completed = run()
      if (storedWhileLeaving || savedValues() !== before) {
        // The save already succeeded; failing to announce it must not report otherwise.
        try { await publish(locks, Math.max(latest, visibleRevision()) + 1) } catch { /* Other tabs still take turns. */ }
      }
      return result(completed)
    }) as T
  } catch (error) {
    if (outcome) return result(outcome)
    if (!busy.signal.aborted) throw error
    throw new WorkspaceSaveError("לשונית אחרת של Dib It מעכבת את השמירה, ולכן השינוי לא נשמר. סגרו או רעננו את הלשוניות האחרות ונסו שוב.")
  } finally {
    clearTimeout(timer)
    unsaved = unsaved.filter(item => item !== save)
  }
}
