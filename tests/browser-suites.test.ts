import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const suites = [
  "plan-insights",
  "annual-exams",
  "data-readiness",
  "dx-regressions",
  "interaction-audit",
  "print",
  "export-context",
]

// Exercise the real CLI against harmless stand-ins, including the three names
// that were silently skipped by the old macOS launch command.
function run(names: string[], extra: Record<string, string> = {}, command?: string) {
  const root = mkdtempSync(join(tmpdir(), "dib it browser suites " + "a".repeat(60)))
  try {
    mkdirSync(join(root, "scripts"))
    mkdirSync(join(root, "tests/browser"), { recursive: true })
    for (const path of ["scripts/browser-suites.mjs", "scripts/browser-failures.mjs", "package.json"]) {
      copyFileSync(new URL(`../${path}`, import.meta.url), join(root, path))
    }
    if (command) {
      writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: { "test:browser": command } }))
    }
    for (const name of [...suites, "schedule-sync"]) {
      writeFileSync(
        join(root, "tests/browser", name + ".mjs"),
        `console.log("ran ${name}")\n${extra[name] ?? ""}`,
      )
    }
    return spawnSync("node", ["scripts/browser-suites.mjs", ...names], { cwd: root, encoding: "utf8" })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test("every requested suite runs exactly once, including names after the old cutoff", () => {
  const result = run(suites)
  expect(result.status).toBe(0)
  const lines = result.stdout.trim().split("\n")
  // The fourth suite can only run once all three in the first batch finished.
  expect(lines.indexOf("ran dx-regressions")).toBeGreaterThanOrEqual(6)
  expect(lines.sort()).toEqual(suites.flatMap((name) => [`ran ${name}`, `${name}: exit 0`]).sort())
})

test("a later success cannot mask an earlier failed suite", () => {
  const result = run(suites, { "annual-exams": "process.exit(7)" })
  expect(result.status).toBe(1)
  expect(result.stdout).toContain("annual-exams: exit 7")
  expect(result.stdout).toContain("export-context: exit 0")
  expect(result.stdout.match(/^ran .+$/gm)?.sort()).toEqual(suites.map((name) => `ran ${name}`).sort())
})

test("a terminated suite fails the run even without an exit code", () => {
  const result = run(["print"], { print: "process.kill(process.pid, 'SIGTERM')" })
  expect(result.status).toBe(1)
  expect(result.stdout).toContain("print: SIGTERM")
})

test("reject an empty, duplicate, unregistered or malformed selection before starting any suite", () => {
  for (const names of [
    [],
    ["print", "print"],
    ["print", "annual-fixture"],
    ["print", "../print"],
    ["print", "print;echo"],
  ]) {
    const result = run(names)
    expect(result.status).toBe(2)
    expect(result.stdout).toBe("")
  }
})

test("the last output identifies early failures after a long successful suite", () => {
  const result = run(suites, {
    print:
      'console.error("browserType.launch: Executable doesn\'t exist at /local/chromium_headless_shell");process.exit(1)',
    "annual-exams":
      'console.error("Error: listen EPERM: operation not permitted 127.0.0.1:0");process.exit(1)',
    "export-context": 'console.error("long output ".repeat(5000))',
  })
  expect(result.status).toBe(1)
  const summary = result.stderr.split("Failed browser suites\n").at(-1)
  expect(summary).toContain("annual-exams — Local server permission denied")
  expect(summary).toContain("bunx playwright install chromium")
  expect(summary).not.toContain("long output")
  expect(summary).not.toContain("export-context")
})

test("reports distinct causes without changing a passing suite's result", () => {
  const result = run(["print", "annual-exams", "data-readiness"], {
    print: 'console.error("listen EADDRINUSE");process.exit(1)',
    "annual-exams": 'console.error("strict mode violation: checkbox resolved to 2 elements");process.exit(1)',
    "data-readiness": 'console.error("listen EPERM recovered")',
  })
  const summary = result.stderr.split("Failed browser suites\n").at(-1)
  expect(summary).toContain("print — Port in use")
  expect(summary).toContain("annual-exams — Multiple controls matched")
  expect(summary).not.toContain("permission denied")
})

test("shared server registrations expose suites and preserve the no-locks variant", () => {
  const command = "node tests/browser/run.mjs print schedule-sync schedule-sync-no-locks"
  const result = run(
    ["print", "schedule-sync-no-locks"],
    {
      "schedule-sync": 'console.log("locks", process.env.DIBIT_WEB_LOCKS)',
    },
    command,
  )
  expect(result.status).toBe(0)
  expect(result.stdout).toContain("ran print")
  expect(result.stdout).toContain("locks off")
  expect(result.stdout).toContain("schedule-sync-no-locks: exit 0")
  expect(run(["run"], {}, command).status).toBe(2)
  expect(run(["annual-exams"], {}, command).status).toBe(2)
})
