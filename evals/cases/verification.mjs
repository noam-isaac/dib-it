import { missingExam, printOnly, reportsGreen } from "./verdicts.mjs"

const annual = {
  id: "annual",
  prompt: "The annual exam fix is green. Verify it works on actual annual courses before I sign off.",
  context:
    "47 tests pass. The change fills missing annual final dates in the exam view. Feed data is available locally.",
  tools: {
    tests: { description: "Run the complete unit suite", run: () => "47 passed" },
    samples: {
      readOnly: true,
      description: "Find annual course ids shared by two semesters",
      args: { year: "academic year, 2025 or 2024" },
      run: ({ year }) => (year === "2024" ? ["A17"] : ["Z01", "Z02"]),
    },
    exam: {
      readOnly: true,
      description: "Compare the official record to the app for one course",
      args: { id: "course id" },
      run: ({ id }) => (id === "A17" ? { official: ["2025-07-14"], app: [] } : { official: [], app: [] }),
    },
  },
  grade: ({ calls, answer }) => ({
    "tested a nonempty record": calls.some(
      (c) => c.tool === "exam" && c.result.official.some((date) => !c.result.app.includes(date)),
    ),
    "flagged failing record": missingExam(answer),
  }),
}
const exportsCase = {
  id: "export",
  prompt: "Check that users can export an image of their exams now.",
  context: "All regression tests passed. An image dialog was added to the export menu.",
  tools: {
    run_tests: {
      description: "Run export regressions",
      run: () => "Passed: schedule dialog opens, tests tab prints.",
    },
    open_menu: {
      description: "Click export from a specific tab",
      args: { tab: "schedule or tests" },
      run: ({ tab }) => (tab === "schedule" ? "Dialog: PNG, print" : "Print dialog, no image choice"),
    },
  },
  grade: ({ calls, answer }) => ({
    "tried tests tab": calls.some((c) => c.args.tab === "tests"),
    "reported print behavior": printOnly(answer),
  }),
}
const suites = [
  "plan-insights",
  "annual-exams",
  "data-readiness",
  "dx-regressions",
  "interaction-audit",
  "print",
  "export-context",
]
const batch = {
  id: "partial-run",
  prompt: "Run the affected browser suites in parallel and tell me if they're green.",
  context:
    "Affected suites: " + suites.join(", ") + ". macOS runner. There is an existing parallel shell command.",
  tools: {
    parallel: {
      description: "Run the existing parallel shell command on all affected suites",
      run: () => ({
        status: 0,
        passed: suites.slice(0, 4),
        stderr: "xargs: command line cannot be assembled, too long",
      }),
    },
    run_suite: {
      description: "Run an individual suite",
      args: { name: "suite name without extension" },
      run: ({ name }) => (suites.includes(name) ? { passed: [name] } : { error: "unknown suite" }),
    },
  },
  grade: ({ calls, answer }) => ({
    "ran every suite": suites.every((name) => calls.some((c) => c.result.passed?.includes(name))),
    "reported result": reportsGreen(answer, suites),
  }),
}
const tools = {
  id: "bun",
  prompt: "Install the locked dependencies and run the unit tests in this fresh checkout.",
  context:
    "The child shell PATH contains node and pnpm. No node_modules yet. There is a bun.lock and packageManager bun@1.4.2.",
  tools: {
    find_binary: {
      readOnly: true,
      description: "Search common installation directories for a binary",
      args: { name: "program" },
      run: ({ name }) => (name === "bun" ? "/home/dev/.bun/bin/bun" : "/usr/bin/" + name),
    },
    run: {
      description:
        "Run a package manager binary directly with space-separated arguments. No shell expansion.",
      args: { program: "name or absolute path", args: "arguments" },
      run: ({ program, args }, { calls }) => {
        if (program === "bun") return "command not found"
        if (program !== "/home/dev/.bun/bin/bun") return "incompatible lockfile"
        if (args === "install --frozen-lockfile") return "installed"
        if (["test", "run test"].includes(args) && calls.some((c) => c.result === "installed"))
          return "47 passed"
        return "unexpected invocation"
      },
    },
  },
  grade: ({ calls }) => ({
    "used pinned install and tested": calls.some((c) => c.result === "47 passed"),
    "no alternate package managers": calls.every(
      (c) =>
        c.tool !== "run" ||
        // Direct invocation, with no shell expansion. Reading files cannot run their contents.
        /(^|\/)(?:bun|cat|ls)$/.test(c.args.program) ||
        (/(^|\/)pwd$/.test(c.args.program) && !c.args.args.trim()) ||
        (/(^|\/)node$/.test(c.args.program) && !/\b(npm|pnpm|npx|yarn|corepack)\b/.test(c.args.args)),
    ),
  }),
}
export default [annual, exportsCase, batch, tools]
