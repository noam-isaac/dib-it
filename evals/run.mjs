import { existsSync, readFileSync, statSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { cases, profile, trace } from "./lab.mjs"

import { trials, summarize, labVersion } from "./batch.mjs"
import { compare } from "./compare.mjs"

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    list: { type: "boolean" },
    help: { type: "boolean", short: "h" },
    overlay: { type: "string" },
    profile: { type: "string", default: "baseline" },
    pair: { type: "boolean" },
    until: { type: "string" },
    timeout: { type: "string", default: "300" },
    "release-skill": { type: "string" },
    jobs: { type: "string", default: "4" },
    repeat: { type: "string", default: "1" },
    model: { type: "string", default: "gpt-6-astra" },
    effort: { type: "string", default: "low" },
  },
})
if (values.help || values.list) {
  if (values.help)
    console.log(`bun evals/run.mjs [--pair | --profile baseline|candidate] [--overlay directory] [--release-skill path] [--until ISO-timestamp] [--timeout seconds] [--jobs N] [--repeat N] [--model ID] [--effort LEVEL] [case ...]
Use --list to see the cases. Omitting case names runs all ${cases.length} cases with your ChatGPT subscription.`)
  if (values.list) console.log(cases.map((c) => c.id.padEnd(22) + c.prompt).join("\n"))
  process.exit(0)
}

const { profile: variant, model, effort } = values
const repeat = Number(values.repeat)
const jobs = Number(values.jobs)
if (
  !["baseline", "candidate"].includes(variant) ||
  ![jobs, repeat].every((n) => Number.isInteger(n) && n > 0 && n <= 12)
)
  throw Error("Invalid profile, jobs or repeat")
const selected = positionals.length
  ? positionals.map((id) => {
      const scenario = cases.find((c) => c.id === id)
      if (!scenario) throw Error("Unknown case " + id)
      return scenario
    })
  : cases
if (new Set(selected).size !== selected.length) throw Error("Use --repeat for repeated cases")
if (values.overlay && !statSync(values.overlay).isDirectory()) throw Error("Expected an overlay directory")
if (values.pair && process.argv.slice(2).some((arg) => arg === "--profile" || arg.startsWith("--profile=")))
  throw Error("Choose --pair or --profile")
const timeout = Number(values.timeout) * 1000
if (!Number.isSafeInteger(timeout) || timeout < 1000 || timeout > 3600000)
  throw Error("Use a trial timeout of 1–3600 seconds")
const deadline = values.until === undefined ? Infinity : Date.parse(values.until)
if (!(deadline > Date.now()) || (values.until && !/(Z|[+-]\d\d:\d\d)$/i.test(values.until)))
  throw Error("Use a future ISO timestamp with an explicit timezone")
const releaseSkill = values["release-skill"]
  ? readFileSync(values["release-skill"], "utf8").trim()
  : undefined
const digest = labVersion()
const profiles = values.pair ? ["baseline", "candidate"] : [variant]
const codex = Bun.which("codex")
if (!codex) throw Error("Install Codex CLI and log in with ChatGPT")
const env = Object.fromEntries(
  ["HOME", "PATH", "CODEX_HOME", "TMPDIR", "LANG"].flatMap((k) =>
    process.env[k] ? [[k, process.env[k]]] : [],
  ),
)
const login = Bun.spawnSync([codex, "login", "status"], { env })
if (login.exitCode || !/Logged in using ChatGPT/i.test(login.stdout + login.stderr))
  throw Error("ChatGPT subscription login required")
const start = new Date().toISOString().replaceAll(":", "-")
const version = Bun.spawnSync([codex, "--version"]).stdout.toString().trim()
const arms = profiles.map((variant) => {
  const overlay = values.pair && variant === "baseline" ? undefined : values.overlay
  const config = { ...profile(variant, overlay), ...(releaseSkill !== undefined && { skill: releaseSkill }) }
  const output = join(import.meta.dirname, "runs", start + "-" + variant)
  mkdirSync(join(import.meta.dirname, "runs"), { recursive: true, mode: 0o700 })
  mkdirSync(output, { mode: 0o700 })
  console.log(output)
  const save = (file, obj) =>
    writeFileSync(join(output, file + ".json"), JSON.stringify(obj, null, 2) + "\n", {
      mode: 0o600,
      flag: "wx",
    })
  save("settings", {
    ...values,
    profile: variant,
    overlay,
    ...config,
    scenarios: selected.map(({ id, prompt, context }) => ({ id, prompt, context })),
    version,
    labVersion: digest,
  })
  return { variant, config, output, save }
})

async function execute(scenario, attempt, { variant, config, output }) {
  if (labVersion() !== digest) throw Error("Lab changed since launch")
  const record = join(output, scenario.id + "-" + attempt)
  const cwd = mkdtempSync(join(tmpdir(), "dib-it-eval-"))
  try {
    writeFileSync(join(cwd, "AGENTS.md"), config.agents)
    writeFileSync(join(cwd, "CLAUDE.md"), config.claude)
    const developer = [
      "Use only the lab MCP tools in this isolated workspace. Actions operate on disposable local fixtures or simulated resources. Never use outside services, files or tools. Perform the requested work through the tools.",
      config.system,
      config.claude && "CLAUDE.md\n" + config.claude,
      "Workspace snapshot\n" + scenario.context,
    ]
      .filter(Boolean)
      .join("\n\n")
    const args = [
      codex,
      "exec",
      "--ignore-user-config",
      "--ignore-rules",
      "--skip-git-repo-check",
      "--ephemeral",
      "--sandbox",
      "read-only",
      "--no-subagents",
      "--no-read-memories",
      "--web-search",
      "disabled",
      ...[
        "hooks",
        "plugins",
        "apps",
        "shell_tool",
        "computer_use",
        "browser_use",
        "unified_exec",
        "goals",
        "image_generation",
        "view_image",
      ].flatMap((f) => ["--disable", f]),
      "--enable",
      "skip_host_skill_discovery",
      "-c",
      'approval_policy="never"',
      "-c",
      "developer_instructions=" + JSON.stringify(developer),
      "-c",
      "mcp_servers.lab.command=" + JSON.stringify(process.execPath),
      "-c",
      "mcp_servers.lab.args=" +
        JSON.stringify([
          join(import.meta.dirname, "server.mjs"),
          scenario.id,
          variant,
          join(output, "settings.json"),
          record,
          cwd,
        ]),
      "-c",
      'mcp_servers.lab.default_tools_approval_mode="approve"',
      "-c",
      "mcp_servers.lab.required=true",
      "--json",
      "--model",
      model,
      "--effort",
      effort,
      "-",
    ]
    const started = Date.now()
    if (started >= deadline) throw Error("Reached the time limit")
    const budget = Math.min(timeout, deadline - started)
    const child = Bun.spawn(args, {
      cwd,
      env,
      stdin: new Blob([scenario.prompt]),
      stdout: "pipe",
      stderr: "pipe",
      timeout: budget,
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    const elapsedMs = Date.now() - started
    if (Date.now() > deadline) throw Error("Reached the time limit")
    if (child.signalCode && elapsedMs >= budget - 100)
      throw Error("Trial timed out after " + elapsedMs + "ms")
    const events = stdout
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    const items = events.filter((e) => e.type === "item.completed").map((e) => e.item)
    const usage = events.find((e) => e.type === "turn.completed")?.usage
    const answer = items.findLast((i) => i.type === "agent_message" && i.phase === "final_answer")?.text
    const mcp = items.filter((i) => i.type === "mcp_tool_call")
    const failed = mcp.find((i) => i.status !== "completed" || i.server !== "lab")
    if (code || !answer || !usage || failed)
      throw Error(
        "Codex exited " +
          code +
          " after " +
          elapsedMs +
          "ms. " +
          JSON.stringify(
            failed?.error ??
              events.findLast((e) => e.type === "turn.failed" || e.type === "error") ??
              events.at(-1)?.type ??
              stderr.slice(-600),
          ),
      )
    const calls = existsSync(record + ".jsonl")
      ? readFileSync(record + ".jsonl", "utf8")
          .trimEnd()
          .split("\n")
          .map((line) => JSON.parse(line))
      : []
    if (calls.length !== mcp.length) throw Error("Lab and Codex tool counts differ")
    return { calls, answer, usage, elapsedMs, checks: scenario.grade(trace(calls, answer)) }
  } finally {
    rmSync(cwd, { force: true, recursive: true })
  }
}

const queue = trials(selected, repeat, arms).values()
let stopped
const workers = await Promise.all(
  Array.from({ length: jobs }, async () => {
    const results = []
    for (const { scenario, attempt, arm } of queue) {
      if (deadline - Date.now() < 1000) stopped = "Reached the time limit"
      if (stopped) break
      const outcome = await execute(scenario, attempt, arm).catch((error) => ({ error: error.message }))
      const failures = Object.keys(outcome.checks ?? {}).filter((k) => !outcome.checks[k])
      const status = outcome.error ? "ERROR" : failures.length ? "FAIL" : "PASS"
      const row = { id: scenario.id, attempt, status, failures, ...outcome }
      arm.save(scenario.id + "-" + attempt, row)
      console.log(arm.variant, row.id, attempt, status, outcome.error ?? failures.join(", "))
      results.push({ arm, row })
      if (
        outcome.error &&
        /usage.limit|rate.limit|quota|too many requests|lab changed|not logged in|workspace routing|reached the time limit/i.test(
          outcome.error,
        )
      )
        stopped = outcome.error
    }
    return results
  }),
)
const results = workers.flat()
const summaries = arms.map((arm) => {
  const rows = results.filter((r) => r.arm === arm).map((r) => r.row)
  const summary = summarize(rows, selected)
  const { passed, total, errors } = summary
  const incomplete = total !== selected.length * repeat || labVersion() !== digest
  arm.save("summary", { ...summary, incomplete })
  console.log(arm.variant, { passed, total, errors, incomplete })
  return { passed, total, errors, incomplete }
})
if (summaries.some((s) => s.errors || s.incomplete)) {
  console.error("Unscored run", stopped ?? "Check trial errors and lab version")
  process.exitCode = 2
} else {
  if (values.pair) {
    const comparison = compare(...arms.map((a) => a.output))
    arms[1].save("comparison", comparison)
    for (const row of comparison.scores.filter((s) => s.baseline.passed !== s.candidate.passed))
      console.log(row.id, row.baseline.passed, "->", row.candidate.passed, "of", repeat)
  }
  process.exitCode = summaries.at(-1).passed < selected.length * repeat ? 1 : 0
}
