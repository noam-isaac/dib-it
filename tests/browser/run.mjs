import { spawn } from "node:child_process"
import { once } from "node:events"
import { startServer } from "./test-server.mjs"

const suites = process.argv.slice(2)
if (!suites.length) throw new Error("Expected browser suites")

// Keep a fresh process and browser per suite. Only Vite's module graph is shared.
const server = await startServer()
try {
  for (const suite of suites) {
    const withoutLocks = suite === "schedule-sync-no-locks"
    const name = withoutLocks ? "schedule-sync" : suite
    const child = spawn(process.execPath, [`tests/browser/${name}.mjs`], {
      stdio: "inherit",
      env: {
        ...process.env,
        DIBIT_SUITE_PORT: String(server.port),
        ...(withoutLocks ? { DIBIT_WEB_LOCKS: "off" } : {}),
      },
    })
    const [code, signal] = await once(child, "exit")
    if (code !== 0) {
      console.error(`${suite} failed (${signal ?? code})`)
      process.exitCode = code ?? 1
      break
    }
  }
} finally {
  await server.close()
}
