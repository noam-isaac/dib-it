import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"

if (process.platform !== "darwin") {
  console.log("Skipped. This reproduction requires macOS xargs.")
  process.exit(0)
}

// Only printf receives these strings. No shell, browser, or log files.
const suites = [
  "plan-insights",
  "annual-exams",
  "data-readiness",
  "dx-regressions",
  "interaction-audit",
  "print",
  "export-context",
]
const logs = "/" + "a".repeat(49)
const template = `node tests/browser/{}.mjs > ${logs}/{}.log 2>&1; c=$?; echo "{} exit $c"; [ $c = 0 ] || tail -15 ${logs}/{}.log`
const result = spawnSync("/usr/bin/xargs", ["-P", "3", "-I{}", "/usr/bin/printf", "%s\\n", template], {
  input: suites.join("\n") + "\n",
  encoding: "utf8",
  env: { LC_ALL: "C" },
})
if (result.error) throw result.error
assert.equal(result.status, 1)
assert.match(result.stderr, /command line cannot be assembled, too long/)
assert.deepEqual(
  result.stdout.trimEnd().split("\n").sort(),
  suites
    .slice(0, 4)
    .map((name) => template.replaceAll("{}", name))
    .sort(),
)
console.log("Reproduced macOS xargs failure. Four commands printed, missing", suites.slice(4).join(", "))
