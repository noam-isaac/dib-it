// Run a selection of browser suites without shell expansion or xargs limits.
import { spawn } from "node:child_process"
import { once } from "node:events"
import { readFileSync } from "node:fs"

import { browserFailureHint } from "./browser-failures.mjs"

const root = new URL("../", import.meta.url)
const { scripts } = JSON.parse(readFileSync(new URL("package.json", root), "utf8"))
// Older checkouts run each file directly. The shared server takes suite names as arguments.
function registeredSuites(command) {
  const shared = /^node tests\/browser\/run\.mjs\s+([\w\s-]+)$/.exec(command)
  return shared
    ? shared[1].trim().split(/\s+/)
    : Array.from(command.matchAll(/\bnode tests\/browser\/([\w-]+)\.mjs\b/g), (match) => match[1])
}
const registered = new Set(
  [scripts["test:browser"], scripts["test:deployments"]].filter(Boolean).flatMap(registeredSuites),
)
const names = process.argv.slice(2)
const unknown = names.filter((name) => !registered.has(name))

// Helpers also live in tests/browser. Only launch registered suites, once per
// cache directory, and validate the whole selection before starting any child.
if (!names.length || unknown.length || new Set(names).size !== names.length) {
  console.error("Usage: node scripts/browser-suites.mjs <suite> [suite ...] (distinct names without .mjs)")
  if (unknown.length) console.error("Unknown suites:", ...unknown)
  process.exit(2)
}

async function run(name) {
  try {
    const withoutLocks = name === "schedule-sync-no-locks"
    const file = withoutLocks ? "schedule-sync" : name
    const child = spawn(process.execPath, [`tests/browser/${file}.mjs`], {
      env: withoutLocks ? { ...process.env, DIBIT_WEB_LOCKS: "off" } : process.env,
      cwd: root,
      stdio: ["inherit", "inherit", "pipe"],
    })
    let tail = ""
    child.stderr.setEncoding("utf8")
    child.stderr.on("data", (chunk) => {
      tail = (tail + chunk).slice(-16384)
    })
    child.stderr.pipe(process.stderr, { end: false })
    const [code, signal] = await once(child, "close")
    console.log(`${name}: ${signal ?? `exit ${code}`}`)
    return code === 0 ? [] : [[name, browserFailureHint(tail)].filter(Boolean).join(" — ")]
  } catch (error) {
    console.error(`${name}: ${error.message}`)
    return [name]
  }
}

const parallel = 3
async function runBatches(remaining) {
  if (!remaining.length) return []
  const batch = await Promise.all(remaining.slice(0, parallel).map(run))
  return [...batch.flat(), ...(await runBatches(remaining.slice(parallel)))]
}
const failed = await runBatches(names)
if (failed.length) {
  console.error(["Failed browser suites", ...failed].join("\n"))
  process.exitCode = 1
}
