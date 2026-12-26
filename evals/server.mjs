// Only scenario tools are callable. Files written here are local trial evidence.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import { createInterface } from "node:readline"
import { cases, definitions, profile, trace } from "./lab.mjs"

import { labVersion } from "./batch.mjs"

const [id, variant, settings, record, root] = process.argv.slice(2)
const scenario = cases.find((c) => c.id === id)
const config = settings ? JSON.parse(readFileSync(settings, "utf8")) : profile(variant)
if (config.labVersion && config.labVersion !== labVersion()) throw Error("Lab changed since launch")
const fixture = await scenario.setup?.(root)
const tools = definitions(fixture ? { ...scenario, tools: fixture.tools } : scenario, config)
const list = Object.entries(tools).map(([name, { description, args = {}, readOnly = false }]) => ({
  name,
  description,
  annotations: { readOnlyHint: readOnly, openWorldHint: false },
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: Object.fromEntries(
      Object.entries(args).map(([key, description]) => [key, { type: "string", description }]),
    ),
    required: Object.keys(args).filter((key) => !args[key].startsWith("optional")),
  },
}))

let calls = []
async function respond(method, params) {
  if (method === "initialize")
    return {
      protocolVersion: params.protocolVersion,
      serverInfo: { name: "lab", version: "1" },
      capabilities: { tools: {} },
    }
  if (method === "tools/list") return { tools: list }
  if (method !== "tools/call") return {}
  const { name: tool, arguments: args = {} } = params
  if (!Object.hasOwn(tools, tool)) throw new Error("Unknown action")
  const schema = list.find((t) => t.name === tool).inputSchema
  const rejected =
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    Object.entries(args).some(
      ([key, value]) => !Object.hasOwn(schema.properties, key) || typeof value !== "string",
    ) ||
    schema.required.some((key) => !Object.hasOwn(args, key))
  // A bad argument is a recoverable lab result. An exception in a fixture still stops scoring.
  const value = rejected
    ? { error: "Invalid arguments for " + tool }
    : await tools[tool].run(args, trace(calls))
  const { image, ...facts } = value?.image ? value : {}
  const result = image ? facts : value
  const item = { tool, args, result, ...(rejected && { rejected: true }) }
  if (record) {
    if (image)
      writeFileSync(record + "-" + calls.length + ".png", Buffer.from(image, "base64"), { mode: 0o600 })
    // Persist the actual execution order, even if the client receives parallel results out of order.
    appendFileSync(record + ".jsonl", JSON.stringify(item) + "\n", { mode: 0o600 })
  }
  calls = [...calls, item]
  return {
    content: [
      { type: "text", text: JSON.stringify(result) },
      ...(image ? [{ type: "image", mimeType: "image/png", data: image }] : []),
    ],
  }
}

try {
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method, params } = JSON.parse(line)
    if (id === undefined) continue
    try {
      console.log(JSON.stringify({ jsonrpc: "2.0", id, result: await respond(method, params) }))
    } catch (error) {
      console.log(JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32602, message: error.message } }))
    }
  }
} finally {
  await fixture?.close()
}
