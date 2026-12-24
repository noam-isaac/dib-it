// Optional measurement; excluded from the normal test pipeline.
// Counts how often one of two deliberately simultaneous checkbox clicks is lost.
// Nothing in the application is patched, so the same script measures any revision.
// DIBIT_BROWSERS=chromium,firefox,webkit and DIBIT_TRIALS=200 are the defaults.
import assert from 'node:assert/strict'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
import { prepareAnnualFeed } from '../../tests/browser/annual-fixture.mjs'

const engines = (process.env.DIBIT_BROWSERS ?? 'chromium,firefox,webkit').split(',')
const trials = Number(process.env.DIBIT_TRIALS ?? 200)
// Control: a gap (for example 40) makes the clicks sequential, so nothing should ever be lost.
const gap = Number(process.env.DIBIT_GAP_MS ?? 0)
const ids = ['11111111', '22222222', '33333333']
const initial = {
  semester: '2026a', tab: 'schedule', theme: 'apple', activePlanId: 'first',
  plans: [{ id: 'first', name: 'First plan', courses: { '2026a': ids.map(id => ({ id, groups: ['01'] })) } }],
}
const catalog = Object.fromEntries(ids.map((id, index) => [id, {
  name: `קורס ${index + 1}`,
  groups: ['01', '02'].map(group => ({ group, lessons: [{ day: 'א', time: '08:00-10:00', type: 'שיעור' }] })),
}]))
const expected = JSON.stringify([['01', '02'], ['01', '02'], ['01']])
const server = await createServer({
  cacheDir: 'node_modules/.vite-diagnostic-tab-writes',
  define: { 'import.meta.env.VITE_ENABLE_GOOGLE_SYNC': '"false"' },
  server: { host: '127.0.0.1', port: 0 },
})

const measure = async engine => {
  const browser = await ({ chromium, firefox, webkit })[engine].launch()
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.hostname === '127.0.0.1' && !url.pathname.startsWith('/data/')) return route.continue()
      const filename = url.pathname.split('/').pop()
      return route.fulfill({ json: filename === 'info.json' ? { currentSemester: '2026a', semesters: { '2026a': {}, '2026b': {} } } : filename.startsWith('courses-') ? catalog : {} })
    })
    const pages = [await context.newPage(), await context.newPage()]
    const errors = []
    let slowest = 0
    await Promise.all(pages.map(async page => {
      page.on('pageerror', error => errors.push(error.message))
      await prepareAnnualFeed(page)
      await page.addInitScript(initial => {
        localStorage.setItem('Dib It Fork Intro Seen', 'true')
        if (!localStorage.getItem('Dib It')) localStorage.setItem('Dib It', JSON.stringify(initial))
      }, initial)
      await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`)
    }))
    const groups = page => page.evaluate(() => JSON.stringify(
      JSON.parse(localStorage.getItem('Dib It')).plans[0].courses['2026a'].map(course => course.groups)))
    const ready = () => Promise.all(pages.map(page => page.waitForFunction(ids => ids.every(id => {
      const inputs = document.querySelectorAll(`#course-${id} input[type=checkbox]`)
      return inputs.length === 2 && inputs[0].checked && !inputs[1].checked
    }), ids)))
    // Queues behind every save already requested. Harmless on revisions that do not take the lock.
    const settled = page => page.evaluate(() => navigator.locks?.request('Dib It workspace', () => {}))
    const trial = async (remaining, lost, disagreed) => {
      if (!remaining) return { lost, disagreed }
      await Promise.all(pages.map(settled))
      await pages[0].evaluate(initial => {
        const value = JSON.stringify(initial)
        localStorage.setItem('Dib It', value)
        window.dispatchEvent(new StorageEvent('storage', { key: 'Dib It', newValue: value }))
      }, initial)
      await ready()
      const target = Date.now() + 30
      const waits = await Promise.all(pages.map((page, index) => page.evaluate(({ id, target }) => new Promise(resolve => {
        setTimeout(() => {
          while (Date.now() < target) { /* Align both clicks to the same millisecond. */ }
          const clicked = performance.now()
          document.querySelectorAll(`#course-${id} input[type=checkbox]`)[1].click()
          navigator.locks.request('Dib It workspace', () => {}).then(() => resolve(performance.now() - clicked))
        }, Math.max(0, target - Date.now() - 5))
      }), { id: ids[index], target: target + index * gap })))
      slowest = Math.max(slowest, ...waits)
      await pages[0].waitForTimeout(40)
      const [left, right] = await Promise.all(pages.map(groups))
      // Without coordination an engine can also leave the tabs with different copies.
      return trial(remaining - 1, lost + (left === expected && right === expected ? 0 : 1), disagreed + (left === right ? 0 : 1))
    }
    await ready()
    const { lost, disagreed } = await trial(trials, 0, 0)
    await Promise.all(pages.map(page => page.reload()))
    const [left, right] = await Promise.all(pages.map(groups))
    assert.deepEqual(errors, [])
    console.log(`${engine} ${browser.version()}: ${lost}/${trials} simultaneous trials lost an edit; ` +
      `${disagreed} left the tabs disagreeing; slowest save ${Math.round(slowest)} ms; after reload: ${left === expected && right === expected ? 'both edits' : `${left} ${right}`}`)
  } finally {
    await browser.close()
  }
}
try {
  await server.listen()
  // Warm the module graph once so the engines do not race Vite's dependency optimizer.
  await server.warmupRequest('/src/main.tsx')
  await Promise.all(engines.map(measure))
} finally {
  await server.close()
}
