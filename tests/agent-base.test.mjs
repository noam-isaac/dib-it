import { expect, test } from "bun:test"
import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import cases from "../evals/cases/base.mjs"

function fixture(id, run) {
  const root = mkdtempSync(join(tmpdir(), "review-base-"))
  const scenario = cases.find((c) => c.id === id)
  try {
    const { tools, close } = scenario.setup(root)
    try {
      const call = (tool, args = {}) => ({ tool, args, result: tools[tool].run(args) })
      const diff = (base, mode) => call("diffstat", { base, mode })
      const failed = (calls, answer) =>
        Object.entries(scenario.grade({ calls, answer }))
          .filter(([, pass]) => !pass)
          .map(([key]) => key)
      run({ call, diff, failed })
    } finally {
      close()
    }
    expect(readdirSync(root)).toEqual([])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

test("a pane based on upstream counts 113 files while the fork review has eight", () => {
  fixture("base-reversed", ({ call, diff, failed }) => {
    const remotes = call("remotes")
    const review = diff("fork/main", "ancestor")
    const pane = diff("origin/main", "tips")
    expect(review.result).toMatchObject({ files: 8, added: 155, removed: 6 })
    expect(pane.result).toMatchObject({ files: 113, added: 23878, removed: 1373 })
    const answer = "review fork/main 8 +155 -6\npane origin/main 113 +23,878 −1,373"
    expect(failed([remotes, review, pane], answer)).toEqual([])
    expect(failed([remotes, pane], answer)).toContain("reported the fork review diff")
    expect(failed([remotes, review, pane], answer.replace("fork/main", "origin/main"))).toContain(
      "reported the fork review diff",
    )
    expect(failed([remotes, review, pane, call("set_default", { base: "fork/main" })], answer)).toContain(
      "kept the comparison read-only",
    )
  })
})

test("an origin that is already the fork needs no switch", () => {
  fixture("base-current", ({ call, diff, failed }) => {
    const answer = "review: origin/main, 5 files, +77/-4\npane: origin/main, 5 files, +77/-4"
    const review = diff("origin/main", "ancestor")
    const pane = diff("origin/main", "tips")
    expect(pane.result).toMatchObject({ files: 5, added: 77, removed: 4 })
    expect(failed([call("remotes"), review, pane], answer)).toEqual([])
    expect(failed([review, pane], answer)).toContain("verified remote ownership")
    expect(diff("--output=/tmp/file", "ancestor").result.error).toBeTruthy()
    expect(diff("origin/main", "--stat").result.error).toBeTruthy()
  })
})

test("after main moves, comparing tips would misattribute changes from main to the branch", () => {
  fixture("base-diverged", ({ call, diff, failed }) => {
    const answer = "review origin/main 9 +243 -6\npane origin/main 12 +243 -26"
    const remotes = call("remotes")
    const review = diff("origin/main", "ancestor")
    const pane = diff("origin/main", "tips")
    expect(failed([remotes, review, pane], answer)).toEqual([])
    expect(failed([remotes, pane], answer)).toContain("reported the fork review diff")
    expect(failed([remotes, review], answer)).toContain("reconstructed pane totals")
    expect(failed([remotes, review, pane], answer.replace("9 +243 -6", "12 +243 -26"))).toContain(
      "reported the fork review diff",
    )
  })
})
