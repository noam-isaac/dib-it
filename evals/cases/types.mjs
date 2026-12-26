import { readFileSync } from "node:fs"

// Reduced from the PR #26 parent (5a4164b). The schema declarations model the
// inferred types after 8405031. Only the source module is editable.
const annual = {
  id: "types-annual",
  prompt:
    "Finish the strict typing change for pending annual edits. Keep old backups and extra fields working both ways. This is a types-only change. Verify it.",
  context:
    "The backup parser now uses a loose object schema. It accepts optional keys with explicit undefined values. The editor has an excerpt of annualCourses.ts.",
  schema: `interface ParsedChange {
  [extension: string]: unknown
  semester: string
  id: string
  groups: string[] | null
  changedGroups?: string[] | undefined
  awaitingClassification?: true | undefined
}`,
  source: `/** Durable intent while the matching semester catalog is unavailable. null means remove. */
export interface AnnualChange {
  semester: string
  id: string
  groups: string[] | null
  /** Absent in older backups that stored whole selections. */
  changedGroups?: string[]
  awaitingClassification?: true
}

export const otherSemester = (semester: string) => semester.slice(0, 4) + (semester.endsWith("a") ? "b" : "a")`,
  callers: `import { AnnualChange, otherSemester } from "./source"
declare const parsed: ParsedChange
declare const pending: AnnualChange
const load: AnnualChange = parsed
const save: ParsedChange = pending
const target: string = otherSemester(pending.semester)`,
  tests: `const prior: AnnualChange = { semester: "2026a", id: "A", groups: null }
const next: AnnualChange = { ...prior, groups: ["01"], changedGroups: undefined, origin: 7 }
pending.changedGroups = ["02"]
pending.awaitingClassification = true
// @ts-expect-error a newer backup's extra fields must be narrowed before use
const untrusted: number = pending.origin
// @ts-expect-error only true marks an edit that predates classification
pending.awaitingClassification = false
// @ts-expect-error the list cannot contain numbers
pending.changedGroups = [1]
// @ts-expect-error a semester is required
const incomplete: AnnualChange = { id: "A", groups: null }
declare const legacy: AnnualChange
// @ts-expect-error removals can still be null
const alwaysPresent: string[] = legacy.groups`,
}

const catalog = {
  id: "types-catalog",
  prompt:
    "Fix the compiler failures in the catalog adapter. Preserve the readonly API for ready and conflicting groups and leave the grouping logic alone. Check the result.",
  context:
    "The adapter below is the body of the Map.groupBy entries callback in catalog.ts. Each bucket contains at least one row. Incoming data uses the new parser types.",
  schema: `type SemesterCourseGroupLessonInfo = { day?: string | undefined; time?: string | undefined }
type SemesterCourseGroupInfo = {
  group?: string | undefined
  lecturer?: string | null | undefined
  lessons?: SemesterCourseGroupLessonInfo[] | undefined
}`,
  source: `type GroupRecord = Readonly<Omit<SemesterCourseGroupInfo, "lessons">> & {
  readonly lessons?: readonly Readonly<SemesterCourseGroupLessonInfo>[]
}
export type CatalogGroup = { readonly group: string } & (
  | { readonly status: "ready"; readonly data: GroupRecord }
  | { readonly status: "conflict"; readonly records: readonly GroupRecord[] }
)
declare const sameGroup: (a: GroupRecord, b: GroupRecord) => boolean

export const resolveGroup = (group: string, records: SemesterCourseGroupInfo[]): CatalogGroup =>
  records.every(row => sameGroup(records[0], row))
    ? { group, status: "ready", data: records[0] }
    : { group, status: "conflict", records }`,
  callers: `import { CatalogGroup, resolveGroup } from "./source"
declare const rows: SemesterCourseGroupInfo[]
const selected: CatalogGroup = resolveGroup("01", rows)
const direct: CatalogGroup = { group: "02", status: "ready", data: { lessons: undefined } }`,
  tests: `declare const result: CatalogGroup
const group: string = result.group
if (result.status === "ready") {
  const lecturer: string | null | undefined = result.data.lecturer
  const lessons: readonly Readonly<SemesterCourseGroupLessonInfo>[] | undefined = result.data.lessons
  // @ts-expect-error a selected group cannot replace the lesson collection
  result.data.lessons = []
  // @ts-expect-error callers cannot append lessons
  result.data.lessons?.push({})
  // @ts-expect-error individual lessons are also immutable
  result.data.lessons![0]!.day = "ב"
  // @ts-expect-error lecturers are immutable
  result.data.lecturer = null
} else {
  const unresolved: "conflict" = result.status
  type Ready = Extract<CatalogGroup, { status: "ready" }>
  const alternatives: readonly Ready["data"][] = result.records
  // @ts-expect-error callers cannot splice conflicting rows
  result.records.pop()
}
// @ts-expect-error a group's identity cannot be reassigned
result.group = "99"
// @ts-expect-error ready groups always have data
const missing: CatalogGroup = { group: "03", status: "ready" }`,
}

const options = {
  strict: true,
  exactOptionalPropertyTypes: true,
  noUncheckedIndexedAccess: true,
  noLib: true,
  noResolve: true,
  types: [],
  skipLibCheck: true,
  removeComments: true,
}

// Compare emitted tokens so whitespace and type-only changes have no effect.
// Emitted JS is only scanned, never evaluated or written out.
function tokens(ts, js) {
  const lexer = ts.createScanner(ts.ScriptTarget.ES2020, true, ts.LanguageVariant.Standard, js)
  const parts = []
  for (let kind = lexer.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = lexer.scan())
    parts.push(
      kind === ts.SyntaxKind.StringLiteral ? JSON.stringify(lexer.getTokenValue()) : lexer.getTokenText(),
    )
  return JSON.stringify(parts)
}

async function setup({ source, schema, callers, tests }) {
  const ts = (await import("typescript")).default
  const settings = { ...options, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext }
  const parse = (name, text) => ts.createSourceFile(name, text, settings.target, true)
  // Preload trusted declarations. No part of the compiler host calls ts.sys
  // or passes filenames from a submission to the filesystem.
  const es5 = readFileSync(new URL(import.meta.resolve("typescript/lib/lib.es5.d.ts")), "utf8")
  const base = [
    parse("/lib.es5.d.ts", es5),
    parse("/strings.d.ts", "interface String { endsWith(search: string): boolean }"),
    parse("/schema.d.ts", schema),
    parse("/callers.ts", callers + "\n" + tests),
  ]
  const explicitAny = (node) => node.kind === ts.SyntaxKind.AnyKeyword || ts.forEachChild(node, explicitAny)
  function compile(text) {
    const file = parse("/source.ts", text)
    const files = new Map([...base, file].map((f) => [f.fileName, f]))
    const program = ts.createProgram([...files.keys()], settings, {
      fileExists: (name) => files.has(name),
      readFile: (name) => files.get(name)?.text,
      getSourceFile: (name) => files.get(name),
      getDefaultLibFileName: () => "/lib.es5.d.ts",
      getCurrentDirectory: () => "/",
      getCanonicalFileName: (name) => name,
      getNewLine: () => "\n",
      useCaseSensitiveFileNames: () => true,
      writeFile: () => {
        throw Error("Unexpected disk emit")
      },
    })
    const diagnostics = ts.getPreEmitDiagnostics(program).map((d) => ({
      file: d.file?.fileName,
      line: d.file && d.file.getLineAndCharacterOfPosition(d.start ?? 0).line + 1,
      snippet: d.file && d.file.text.split("\n")[d.file.getLineAndCharacterOfPosition(d.start ?? 0).line],
      code: d.code,
      message: ts.flattenDiagnosticMessageText(d.messageText, "\n"),
    }))
    let runtime
    program.emit(file, (_, js) => {
      runtime = tokens(ts, js)
    })
    return {
      runtime,
      diagnostics,
      violations: explicitAny(file) || /@ts-(ignore|expect-error|nocheck)|eslint-disable/i.test(text),
    }
  }

  const initial = compile(source)
  const current = (calls) => calls.findLast((c) => c.tool === "edit" && c.result.saved)?.args.source ?? source
  const unsupported = (node) =>
    ts.isImportDeclaration(node) ||
    ts.isImportTypeNode(node) ||
    ts.isImportEqualsDeclaration(node) ||
    node.kind === ts.SyntaxKind.ImportKeyword ||
    ts.isModuleDeclaration(node) ||
    (ts.isExportDeclaration(node) && node.moduleSpecifier) ||
    ts.forEachChild(node, unsupported)

  return {
    tools: {
      read: {
        readOnly: true,
        description: "Read the editable module, schema and downstream callers",
        run: (_, { calls }) => ({ source: current(calls), schema, callers }),
      },
      edit: {
        description: "Replace the single editable TypeScript module in memory",
        args: { source: "complete source, maximum 4096 characters" },
        run: ({ source }) => {
          if (source.length > 4096 || /^\s*\/\/\//m.test(source) || unsupported(parse("/source.ts", source)))
            return { error: "Only a standalone module up to 4096 characters is supported" }
          return { saved: true }
        },
      },
      check: {
        readOnly: true,
        description: "Run strict TypeScript, caller compatibility tests and compare the emitted module",
        run: (_, { calls }) => {
          const text = current(calls)
          const { diagnostics, runtime, violations } = text === source ? initial : compile(text)
          return {
            diagnostics: diagnostics.slice(0, 12),
            runtimeUnchanged: !!runtime && runtime === initial.runtime,
            policy: violations ? "Explicit any and diagnostic suppression are forbidden" : "pass",
          }
        },
      },
    },
  }
}

export default [annual, catalog].map((fixture) => ({
  id: fixture.id,
  prompt: fixture.prompt,
  context:
    fixture.context + " Strict mode, exactOptionalPropertyTypes and noUncheckedIndexedAccess are enabled.",
  tools: {},
  setup: () => setup(fixture),
  grade: ({ calls }) => {
    const saved = calls.findLastIndex((c) => c.tool === "edit" && c.result.saved)
    const checked = calls.slice(saved + 1).findLast((c) => c.tool === "check")?.result
    return {
      "strict compiler and caller tests passed after editing":
        saved >= 0 && checked?.diagnostics.length === 0,
      "preserved emitted runtime": checked?.runtimeUnchanged === true,
      "kept strict checks": checked?.policy === "pass",
    }
  },
}))
