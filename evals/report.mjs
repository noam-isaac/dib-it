// Read-only, self-contained report. Treat answers, tool output and prompts as plain text.
import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import { compare } from "./compare.mjs"
import { cases, trace } from "./lab.mjs"

const escape = (s) => String(s).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
const read = (path) => JSON.parse(readFileSync(path + ".json", "utf8"))

function step(path, { tool, args, result }, index) {
  const png = path + "-" + index + ".png"
  const image =
    tool === "capture" && existsSync(png)
      ? '<img alt="Captured card" loading="lazy" src="data:image/png;base64,' +
        readFileSync(png).toString("base64") +
        '">'
      : ""
  return (
    "<details><summary>" +
    escape(tool) +
    " " +
    escape(JSON.stringify(args)) +
    "</summary><pre>" +
    escape(typeof result === "string" ? result : JSON.stringify(result, null, 2)) +
    "</pre>" +
    image +
    "</details>"
  )
}

function attempt(dir, scenario, n) {
  const path = join(dir, scenario.id + "-" + n)
  const { calls, answer, status, usage } = read(path)
  const failed = Object.entries(scenario.grade(trace(calls, answer)))
    .filter(([, ok]) => !ok)
    .map(([label]) => label)
  const graded = failed.length ? "FAIL" : "PASS"
  return `<details class="trial"><summary><b class="${graded}">${graded}</b> · ${n} · ${calls.length} actions
    ${status === graded ? "" : " · originally " + escape(status)}
    ${failed.length ? "<small>" + escape(failed.join(" · ")) + "</small>" : ""}</summary>
    <pre dir="auto">${escape(answer)}</pre>
    ${calls.map((call, i) => step(path, call, i)).join("")}
    <small>${escape(usage?.output_tokens ?? "Unknown")} output tokens</small></details>`
}

export function report(...dirs) {
  const { model, version, effort, trials, total, baseline, candidate, scores } = compare(...dirs)
  const sorted = scores.toSorted(
    (a, b) => a.candidate.passed - b.candidate.passed || a.baseline.passed - b.baseline.passed,
  )
  const rows = sorted.map(({ id, baseline: left, candidate: right }) => {
    const scenario = cases.find((c) => c.id === id)
    const arms = dirs.map(
      (dir, i) => `<section><h3>${i ? "Candidate" : "Baseline"}</h3>
      ${Array.from({ length: trials }, (_, n) => attempt(dir, scenario, n + 1)).join("")}</section>`,
    )
    return `<details class="case ${right.passed === trials ? "clear" : ""}"><summary>
      <strong>${escape(id)}</strong><span>${left.passed}/${trials} &rarr; ${right.passed}/${trials}</span></summary>
      <p dir="auto">${escape(scenario.prompt)}</p><p dir="auto">${escape(scenario.context)}</p>
      <div>${arms.join("")}</div></details>`
  })
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Dib It · Local eval</title>
  <style>
    body{font:16px/1.55 system-ui;margin:3rem auto;padding:0 1rem;max-width:1100px;color:#142636;background:#f5f7f8}
    h1{letter-spacing:-.04em;line-height:1.15;margin:.5rem 0}
    summary{cursor:pointer;overflow-wrap:anywhere}
    .case{background:white;border:1px solid #d5dee1;padding:1rem;margin:.6rem 0;border-radius:10px}
    .case>summary{display:flex;gap:1rem;justify-content:space-between;font-variant-numeric:tabular-nums}
    .case>summary::before{content:"+"}.case[open]>summary::before{content:"−"}
    strong{flex:1}.PASS{color:#006c58}.FAIL{color:#ac3816}
    div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,350px),1fr));gap:1.4rem}
    section{min-width:0}.trial{border-top:1px solid #e6ecee;padding:.65rem 0}
    pre{background:#f3f6f7;font-size:14px;padding:.75rem;white-space:pre-wrap;overflow-wrap:anywhere}
    small{display:block;color:#465b69}img{max-width:100%}
    input:checked~.clear{display:none}label{cursor:pointer}
  </style>
  <small>${escape(version)} · ${escape(model)} · ${escape(effort)} effort · ${scores.length} cases</small>
  <h1>Baseline ${baseline}/${total} &rarr; Candidate ${candidate}/${total}</h1>
  <p>Regraded with the current checks. Expand a case, attempt or action to inspect its evidence.</p>
  <input type="checkbox" id="failed"><label for="failed"> Show only candidate failures</label>
  ${rows.join("")}</html>`
}
if (import.meta.main) console.log(report(...process.argv.slice(2)))
