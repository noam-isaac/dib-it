import { createHash } from "node:crypto"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"

// Compare the files that supplied the tools. Graders may still be re-run on stored traces.
export function labVersion() {
  const contents = (folder) =>
    readdirSync(join(import.meta.dirname, folder))
      .filter((name) => /\.(mjs|html)$/.test(name))
      .sort()
      .map((name) => join(folder, name))
  const files = [
    "run.mjs",
    "batch.mjs",
    "lab.mjs",
    "server.mjs",
    "snapshot.mjs",
    "links.mjs",
    "../scripts/check-fork.mjs",
    "../scripts/browser-failures.mjs",
    "../bun.lock",
    ...contents("cases"),
    ...contents("fixtures"),
  ]
  return files
    .reduce(
      (hash, name) =>
        hash
          .update(name + "\0")
          .update(readFileSync(join(import.meta.dirname, name)))
          .update("\0"),
      createHash("sha256"),
    )
    .digest("hex")
}

export function trials(selected, repeat, profiles) {
  // Keep attempts close in time and alternate which arm starts first.
  return Array.from({ length: repeat }, (_, i) =>
    selected.flatMap((scenario, j) =>
      ((i + j) % 2 ? profiles.toReversed() : profiles).map((arm) => ({ scenario, attempt: i + 1, arm })),
    ),
  ).flat()
}

export function summarize(rows, selected) {
  const counts = (runs) => ({
    passed: runs.filter((r) => r.status === "PASS").length,
    total: runs.length,
    errors: runs.filter((r) => r.status === "ERROR").length,
  })
  return {
    ...counts(rows),
    cases: selected.map(({ id }) => {
      const runs = rows.filter((row) => row.id === id)
      return { id, ...counts(runs), failures: [...new Set(runs.flatMap((r) => r.failures))] }
    }),
  }
}
