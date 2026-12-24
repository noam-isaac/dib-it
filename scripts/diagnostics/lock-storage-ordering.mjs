// Optional measurement; excluded from the normal test pipeline and independent of the application.
// Three tabs repeatedly increment one localStorage counter, each time inside the same exclusive
// Web Lock. A missing increment means the lock was granted before the previous write was visible,
// which is why src/workspaceLock.ts also publishes a revision. See docs/simultaneous-tabs.md.
import { createServer } from 'node:http'
import { chromium, firefox, webkit } from 'playwright'

const rounds = Number(process.env.DIBIT_TRIALS ?? 1000)
const server = createServer((_request, response) => {
  response.setHeader('content-type', 'text/html')
  response.end('<!doctype html><title>Lock ordering</title>')
}).listen(0, '127.0.0.1')
await new Promise(resolve => server.once('listening', resolve))
try {
  await Promise.all(Object.entries({ chromium, firefox, webkit }).map(async ([engine, type]) => {
    const browser = await type.launch()
    try {
      const context = await browser.newContext()
      const pages = await Promise.all([1, 2, 3].map(() => context.newPage()))
      await Promise.all(pages.map(page => page.goto(`http://127.0.0.1:${server.address().port}`)))
      await Promise.all(pages.map(page => page.evaluate(async rounds => {
        const increment = async remaining => {
          if (!remaining) return
          await navigator.locks.request('counter', () => {
            localStorage.setItem('counter', String(Number(localStorage.getItem('counter')) + 1))
          })
          return increment(remaining - 1)
        }
        await increment(rounds)
      }, rounds)))
      await pages[0].waitForTimeout(300)
      const counted = await pages[0].evaluate(() => Number(localStorage.getItem('counter')))
      console.log(`${engine} ${browser.version()}: ${pages.length * rounds - counted}/${pages.length * rounds} locked increments were lost`)
    } finally {
      await browser.close()
    }
  }))
} finally {
  server.close()
}
