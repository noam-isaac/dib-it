import { expect, test } from "bun:test"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { cases } from "../evals/lab.mjs"
import { report } from "../evals/report.mjs"

test("the report regrades both sides and never interprets model text as markup", () => {
  const dir = mkdtempSync(join(tmpdir(), "dibit-report-"))
  try {
    const { id, prompt, context } = cases.find((c) => c.id === "fork")
    const save = (name, data) => writeFileSync(join(dir, name + ".json"), JSON.stringify(data))
    save("settings", {
      model: "test",
      version: "1",
      effort: "low",
      repeat: "1",
      scenarios: [{ id, prompt, context }],
    })
    save("fork-1", {
      id,
      attempt: 1,
      status: "PASS",
      calls: [{ tool: "repo_info", args: { repo: "<style>" }, result: "</pre>" }],
      answer: "<script>alert('test')</script>",
    })
    const html = report(dir, dir)
    expect(html).toContain("Candidate 0/1")
    expect(html).toContain("originally PASS")
    expect(html).toContain("&lt;style&gt;")
    expect(html).toContain("&lt;script&gt;")
    expect(html).not.toContain("<script>")
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
