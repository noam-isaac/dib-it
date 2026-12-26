import { expect, test } from "bun:test"
import { trials, labVersion, summarize } from "../evals/batch.mjs"
import { compare } from "../evals/compare.mjs"
import { mkdtempSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

test("interleave profiles and keep exactly one trial for each case and attempt", () => {
  const profiles = ["baseline", "candidate"]
  const rows = trials(["a", "b"], 2, profiles)
  expect(rows.map((r) => r.arm[0] + r.scenario + r.attempt)).toEqual([
    "ba1",
    "ca1",
    "cb1",
    "bb1",
    "ca2",
    "ba2",
    "bb2",
    "cb2",
  ])
  expect(profiles).toEqual(["baseline", "candidate"])
  expect(trials(["a"], 1, ["baseline"])).toHaveLength(1)
  expect(
    summarize(
      [
        { id: "a", status: "PASS", failures: [] },
        { id: "a", status: "FAIL", failures: ["old"] },
        { id: "a", status: "ERROR", failures: [] },
      ],
      [{ id: "a" }],
    ).cases[0],
  ).toEqual({ id: "a", passed: 1, total: 3, errors: 1, failures: ["old"] })
})

test("a mixed fixture comparison fails before reading scores", () => {
  const dirs = ["a", "b"].map((s) => mkdtempSync(join(tmpdir(), "eval-" + s + "-")))
  try {
    const version = labVersion()
    expect(version).toBe(labVersion())
    dirs.forEach((dir, i) =>
      writeFileSync(join(dir, "settings.json"), JSON.stringify({ labVersion: i ? version : "changed" })),
    )
    expect(() => compare(...dirs)).toThrow("Unmatched tool or fixture version")
  } finally {
    dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
  }
})

test("deadline, timeout and duplicate cases are validated before any login or trial", () => {
  for (const [args, message] of [
    [["--until", "2020-01-01T00:00:00Z"], "future ISO"],
    [["--until", "2999-01-01T00:00:00"], "future ISO"],
    [["--timeout", "0"], "trial timeout"],
    [["--pair", "--profile", "baseline"], "Choose --pair"],
    [["fork", "fork"], "Use --repeat"],
  ]) {
    const command = Bun.spawnSync(
      [process.execPath, join(import.meta.dirname, "../evals/run.mjs"), ...args],
      { env: { PATH: "" } },
    )
    expect(command.exitCode).not.toBe(0)
    expect(command.stderr.toString()).toContain(message)
  }
})
