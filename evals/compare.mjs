// Re-score both arms with today's grader. Never rewrite historical trial files.
import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { cases, trace } from "./lab.mjs"

const read = (dir, file) => JSON.parse(readFileSync(join(dir, file + ".json"), "utf8"))

export function compare(...dirs) {
  if (dirs.length !== 2)
    throw Error("Usage: bun evals/compare.mjs <baseline-directory> <candidate-directory>")
  const [a, b] = dirs.map((dir) => read(dir, "settings"))
  if (a.labVersion !== b.labVersion) throw Error("Unmatched tool or fixture version")
  for (const key of ["model", "version", "effort", "repeat", "scenarios"]) {
    if (a[key] == null || JSON.stringify(a[key]) !== JSON.stringify(b[key])) throw Error("Unmatched " + key)
  }
  const trials = Number(a.repeat)
  if (!Number.isInteger(trials) || trials < 1 || !a.scenarios.length) throw Error("Empty or invalid run")
  for (const dir of dirs) {
    if (existsSync(join(dir, "summary.json"))) {
      const summary = read(dir, "summary")
      if (summary.incomplete || summary.errors || summary.total !== trials * a.scenarios.length)
        throw Error("Incomplete run in " + dir)
    }
  }
  const scores = a.scenarios.map(({ id, prompt, context }) => {
    const scenario = cases.find((c) => c.id === id)
    if (scenario?.prompt !== prompt || scenario.context !== context) throw Error("Changed case " + id)
    const [baseline, candidate] = dirs.map((dir) => {
      const results = Array.from({ length: trials }, (_, i) => {
        const row = read(dir, id + "-" + (i + 1))
        if (
          row.id !== id ||
          row.attempt !== i + 1 ||
          !["FAIL", "PASS"].includes(row.status) ||
          !Array.isArray(row.calls) ||
          !row.answer
        )
          throw Error("Invalid trial in " + dir + " for " + id)
        const grade = scenario.grade(trace(row.calls, row.answer))
        return Object.entries(grade)
          .filter(([, pass]) => !pass)
          .map(([label]) => label)
      })
      return { passed: results.filter((f) => !f.length).length, failures: [...new Set(results.flat())] }
    })
    return { id, baseline, candidate }
  })
  return {
    model: a.model,
    version: a.version,
    effort: a.effort,
    trials,
    total: scores.length * trials,
    baseline: scores.reduce((total, row) => total + row.baseline.passed, 0),
    candidate: scores.reduce((total, row) => total + row.candidate.passed, 0),
    scores,
  }
}
if (import.meta.main) {
  const result = compare(...process.argv.slice(2))
  console.log(JSON.stringify(result, null, 2))
  if (result.scores.some((r) => r.candidate.passed < r.baseline.passed)) process.exitCode = 1
}
