# Simultaneous tabs

Edits made at the same moment in two tabs of the site both survive. This closes the
limitation deferred in [the PR #35 handoff](pr35-handoff.md). The saved-data format
and Google protocol are unchanged.

## How saving works

`src/workspaceLock.ts` runs each save as one step: read the stored workspace, derive
the change, validate it and write it, all while holding an exclusive
[Web Lock](https://developer.mozilla.org/docs/Web/API/Web_Locks_API) shared by every
tab. The next tab reads only after the previous one has written. Steps are
synchronous functions, so a network request or dialog cannot run inside the lock.

**The lock alone is not enough.** Browsers grant locks and copy localStorage between
processes separately, so a tab can receive the lock before it sees the previous write.
`scripts/diagnostics/lock-storage-ordering.mjs` measures this without the application:
of 3,000 locked increments, WebKit lost 283, Firefox 25 and Chromium none. The earlier
prototype was tested only in Chromium. Every save therefore increments a small counter
(`Dib It Revision`) after its data, and announces it by holding a lock with that number
in its name for up to five seconds. The next holder waits, for at most one second,
until its own localStorage has reached the announced number. The counter contains no
schedule data and is not included in backups or Google copies.

**Edits appear before they are stored.** `saveEdit` shows an edit immediately and
applies it again to the latest stored copy inside the lock. Checkboxes, typing and
rapid repeated clicks behave as before even if another tab is saving. A failed save
removes the edit from the screen and shows the existing notice. A page reopened with the Back
button reads the stored copy again, because Safari does not report the changes it missed.

Google sync, restore, reset and plan changes are not shown early. Their success
message, dialog closing or page reload waits for the actual result.

## What each writer does

| Writer | Behavior |
| --- | --- |
| Edits (`useDibIt`, `saveEdit`) | Applied to the plan they were made in, even if another tab opens a different plan first. A control that was already stale when used is still ignored. |
| Plan create, rename, switch, delete | The current workspace is read inside the lock. A second quick submission does not create a second plan. |
| Edit against deletion or reset | The deletion wins. The other tab says that the edit was not saved; deleted schedules cannot return. |
| File restore | The reviewed contents are compared again inside the lock. An unreviewed edit stops the restore and asks for another review. |
| Google download or merge | The expected local contents, sync receipt and retained navigation are read inside the lock. The result is known before the shared baseline or status changes. Network requests stay outside. |
| Pending-upload record | Read and updated inside the lock, because tabs signed in to one account share it. |
| Catalog reconciliation and legacy migration | Part of the same locked step as the save that causes them. Loading a catalog takes the lock only if it changes the schedules. |
| Workspace reset | Waits for another tab's current save, then deletes. |

`useLocalStorage` now initializes only display preferences, never the workspace.

## Limits

- **Browsers without Web Locks** (before Chrome 69, Firefox 96 and Safari 15.4, or a page
  served without HTTPS) keep the earlier uncoordinated behavior. Simultaneous edits can
  still overwrite each other there. Editing is not blocked and no warning is shown.
- **A tab still running an older version of the site** does not take the lock. It can
  overwrite, or be overwritten by, a simultaneous edit until it is refreshed.
- **Closing, reloading or leaving a page** before an edit receives the lock stores the edit
  directly, without the lock. Otherwise it would be lost. This happens on `beforeunload`,
  because Firefox can stop a closing tab's script during `pagehide`; mobile browsers that
  send only `pagehide` use that. Saves normally take a few
  milliseconds, so this needs another tab to save at that same moment to cause a loss.
- **A tab that stops responding while saving** delays the others. After ten seconds without
  a turn they report that the change was not saved, rather than writing without
  coordination. A tab's own queue of saves does not count towards that time. Opening a page
  still works, and Google sync tries again by itself.
- **A very long stream of edits**, such as dragging in the color picker, is shown at once but
  is stored a few seconds behind. Closing or reloading the page stores the rest.
- Two edits to the same value still end with the later one. Display preferences are
  outside the workspace and are not coordinated.

## Checks

- `node tests/browser/concurrent-tabs.mjs` runs two real tabs with controlled overlaps in
  both orders, for edits, plan operations, restore, reset and cloud downloads. It also
  covers failed saves, closing the page, a stuck tab, the ordering rule above, the
  fallback without locks and 60 uncontrolled simultaneous trials. `DIBIT_BROWSER`
  selects Firefox or WebKit; `DIBIT_SCENARIO` selects one scenario by name.
- `DIBIT_WEB_LOCKS=off node tests/browser/schedule-sync.mjs` repeats the sync suite as a
  browser without Web Locks.
- `bun test tests/workspace-lock.test.ts` covers order, visibility, errors and the fallback.
- `node scripts/diagnostics/concurrent-tab-writes.mjs` counts lost edits in 200 simultaneous
  trials per browser without changing the application, so it can compare revisions.

| 200 simultaneous trials | Before | After |
| --- | --- | --- |
| Chromium 153 | 200 lost an edit | 0 |
| Firefox 155 | 200 lost an edit | 0 |
| WebKit 26.6 | 200 lost an edit | 0 |

Measured on macOS on 2026-12-24 with both clicks forced into the same millisecond. These
are stress results, not a frequency for ordinary use.

A browser test that reads storage after a click must first wait for the save. Use
`evaluateSaved` or `savesFinished` from `tests/browser/saved-workspace.mjs`; this also keeps
"nothing was saved" checks meaningful.
