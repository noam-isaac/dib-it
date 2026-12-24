import { useCallback, useEffect, useState } from "react"
import type { DibIt } from "./schemas"
import { getDefaultSemester, getSemesterCatalogs, refreshAnnualData, subscribeCatalog } from "./catalogData"
import { activePlanView, updateActivePlan, reconcileActivePlan, PlanWorkspace } from "./plans"
import { rememberWorkspaceTime } from "./workspaceTime"
import { scheduleKey } from "./scheduleSync"
import { readWorkspace, reportWorkspaceSaveError, writeWorkspace, type WorkspaceImportSource } from "./workspaceStorage"
import { decodeWorkspace } from "./workspaceFormat"
import { inWorkspaceLock, WorkspaceSaveError } from "./workspaceLock"

const saveWorkspace = (workspace: PlanWorkspace, source?: WorkspaceImportSource) => {
  const previous = (() => { try { return scheduleKey(getWorkspace()) } catch { return undefined } })()
  const saved = writeWorkspace(workspace, source)
  if (previous !== scheduleKey(saved)) rememberWorkspaceTime(saved, Date.now(), "device")
}
const attemptWorkspaceSave = (save: () => void) => {
  try {
    save()
  } catch (error) { reportWorkspaceSaveError(error); throw error }
}
export const prepareWorkspace = (workspace: DibIt | PlanWorkspace) => reconcileActivePlan(decodeWorkspace(workspace), getSemesterCatalogs())

/** Report a failed locked save, including one that never received the lock. */
const reportFailure = async <T>(save: Promise<T>): Promise<T> => {
  try { return await save } catch (error) { reportWorkspaceSaveError(error); throw error }
}

const catalogUpdate = () => {
  const workspace = getWorkspace()
  const updated = reconcileActivePlan(workspace, getSemesterCatalogs())
  return JSON.stringify(updated) === JSON.stringify(workspace) ? undefined : updated
}
/** Loading a catalog usually changes nothing, so opening a page must not depend on another tab's save. */
export const reconcileCatalogs = () => reportFailure((async () => {
  if (!catalogUpdate()) return
  await inWorkspaceLock(() => {
    const updated = catalogUpdate()
    if (updated) saveWorkspace(updated)
  })
})())
export const refreshAnnualClassification = async () => {
  await refreshAnnualData()
  await reconcileCatalogs()
}

export const getWorkspace = () => {
  const workspace = readWorkspace()
  const semester = workspace.semester || getDefaultSemester()
  // The initial display can use the current semester without rewriting saved data on opening.
  return semester === workspace.semester ? workspace : { ...workspace, semester }
}
/**
 * Explicit replacement step for synchronization. `setWorkspace`, `setDibIt` and `updateDibIt` write
 * immediately, so application code may call them only inside `inWorkspaceLock`. Screens use
 * `replaceWorkspace` and `useDibIt` or `saveEdit`, which take the lock themselves.
 */
export const setWorkspace = (workspace: DibIt | PlanWorkspace, source?: WorkspaceImportSource) =>
  attemptWorkspaceSave(() => saveWorkspace(prepareWorkspace(workspace), source))
/**
 * Replace the workspace for restores and plan management. `next` runs inside the lock, so it must
 * read the current workspace itself; returning undefined leaves it unchanged and resolves to false.
 */
export const replaceWorkspace = (next: () => DibIt | PlanWorkspace | undefined, source?: WorkspaceImportSource) =>
  reportFailure(inWorkspaceLock(() => {
    const workspace = next()
    if (!workspace) return false
    saveWorkspace(prepareWorkspace(workspace), source)
    return true
  }, { saveOnClose: true }))
export const getDibIt = () => activePlanView(getWorkspace())
/** Explicit active-view replacement for legacy migration; UI edits use saveEdit. */
export const setDibIt = (dibIt: DibIt) =>
  attemptWorkspaceSave(() => saveWorkspace(updateActivePlan(getWorkspace(), dibIt, getSemesterCatalogs())))

type Edit = { update: (current: DibIt) => DibIt; planId: string; semester: string | undefined }
/** Apply an edit to the plan it was made in, leaving whichever plan is open now selected. */
const applyEdit = (workspace: PlanWorkspace, { update, planId, semester }: Edit): PlanWorkspace => {
  if (!workspace.plans.some(plan => plan.id === planId))
    throw new WorkspaceSaveError("השינוי לא נשמר כי מערכת השעות נמחקה או הוחלפה בלשונית אחרת.")
  const origin = { ...workspace, activePlanId: planId }
  const current = activePlanView(origin)
  const updated = update(current)
  return updated === current ? workspace
    : { ...updateActivePlan(origin, updated, getSemesterCatalogs(), semester), activePlanId: workspace.activePlanId }
}
/** The immediate form of `saveEdit`, for tests and code that already holds the lock. */
export const updateDibIt = (update: (current: DibIt) => DibIt, expectedPlanId?: string, editSemester?: string) => attemptWorkspaceSave(() => {
  const workspace = getWorkspace()
  if (expectedPlanId && workspace.activePlanId !== expectedPlanId) return
  const updated = applyEdit(workspace, { update, planId: workspace.activePlanId, semester: editSemester })
  if (updated !== workspace) saveWorkspace(updated)
})

// Edits waiting for the lock are shown at once, so controls and typing never wait for storage.
// Only the stored workspace is authoritative: each edit is applied again to it inside the lock.
let waitingEdits: readonly Edit[] = []
const displayListeners = new Set<() => void>()
const setWaitingEdits = (edits: readonly Edit[]) => { waitingEdits = edits }
const refreshDisplay = () => displayListeners.forEach(listener => listener())
/** The stored workspace together with this tab's edits that are still being saved. */
export const getDisplayedWorkspace = () => waitingEdits.reduce((workspace, edit) => {
  // A failing edit is reported when it is saved, not while drawing the screen.
  try { return applyEdit(workspace, edit) } catch { return workspace }
}, getWorkspace())

/**
 * Save an edit after any save already in progress in this or another tab. A control for a plan
 * that is no longer open is ignored; once accepted, the edit stays with the plan it was made in
 * even if another tab opens a different one first.
 */
export const saveEdit = (update: Edit["update"], expectedPlanId?: string, semester?: string) => reportFailure((async () => {
  const { activePlanId } = getDisplayedWorkspace()
  if (expectedPlanId && activePlanId !== expectedPlanId) return
  const edit: Edit = { update, planId: activePlanId, semester }
  const settle = () => setWaitingEdits(waitingEdits.filter(item => item !== edit))
  setWaitingEdits([...waitingEdits, edit])
  refreshDisplay()
  try {
    await inWorkspaceLock(() => {
      settle()
      const workspace = getWorkspace()
      const updated = applyEdit(workspace, edit)
      if (updated === workspace) refreshDisplay()
      else saveWorkspace(updated)
    }, { saveOnClose: true })
  } catch (error) {
    settle()
    refreshDisplay()
    throw error
  }
})())

export const useWorkspace = () => {
  const [workspace, setWorkspace] = useState(getDisplayedWorkspace)
  useEffect(() => {
    const refresh = () => {
      // Keep the last rendered copy on a corrupt/future update; every writer rechecks storage.
      try { setWorkspace(getDisplayedWorkspace()) } catch (error) { reportWorkspaceSaveError(error) }
    }
    const changed = (event: StorageEvent) => {
      if (event.key === "Dib It" || event.key === null) refresh()
    }
    // Safari does not report changes made while this page was in the Back button's cache.
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh() }
    window.addEventListener("storage", changed)
    window.addEventListener("pageshow", restored)
    displayListeners.add(refresh)
    const unsubscribe = subscribeCatalog(refresh)
    return () => {
      window.removeEventListener("storage", changed)
      window.removeEventListener("pageshow", restored)
      displayListeners.delete(refresh)
      unsubscribe()
    }
  }, [])
  return workspace
}
export const useDibIt = () => {
  const workspace = useWorkspace()
  const view = activePlanView(workspace)
  const update = useCallback((change: (current: DibIt) => DibIt) => {
    void saveEdit(change, view.activePlanId, view.semester)
  }, [view.activePlanId, view.semester])
  return [view, update] as const
}

export type { DibIt, DibItCourse } from "./schemas"
