import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import { initializeTestEnvironment } from "@firebase/rules-unit-testing"
import { doc, getDoc, onSnapshot, runTransaction, setDoc, disableNetwork, enableNetwork, serverTimestamp, Timestamp } from "firebase/firestore"
import { createServer } from "vite"

assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8086")
const until = async check => {
  const deadline = Date.now() + 15000
  while (!check()) {
    if (Date.now() > deadline) throw new Error("Emulator sync did not settle")
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

test("real Firestore clients sync, reconnect, and preserve competing edits", { timeout: 60000 }, async () => {
  const server = await createServer({
    cacheDir: "node_modules/.vite-test-integration-schedule-sync",
    server: { middlewareMode: true, hmr: false },
  })
  const environment = await initializeTestEnvironment({
    projectId: "demo-dibit",
    firestore: { host: "127.0.0.1", port: 8086, rules: await readFile(new URL("../../firestore.rules", import.meta.url), "utf8") },
  })
  const clients = []
  try {
    const { scheduleKey, withLocalNavigation } = await server.ssrLoadModule("/src/scheduleSync.ts")
    const { readGoogleCopy } = await server.ssrLoadModule("/src/googleWorkspace.ts")
    const { normalizePlans } = await server.ssrLoadModule("/src/plans.ts")
    const legacy = { courses: { "2026a": [{ id: "legacy", groups: ["01"] }] }, extra: "preserved" }
    const decodedLegacy = readGoogleCopy(legacy)
    assert.equal(decodedLegacy.workspace.schemaVersion, 1)
    assert.equal(decodedLegacy.revision, 0)
    assert.deepEqual(JSON.parse(decodedLegacy.source.raw), legacy)
    const versionedLegacy = readGoogleCopy({ protocol: 2, revision: 4, savedAt: Timestamp.fromMillis(1000), workspace: legacy })
    assert.equal(versionedLegacy.savedAt, 1000)
    assert.deepEqual(JSON.parse(versionedLegacy.source.raw), legacy)
    assert.throws(() => readGoogleCopy({ ...decodedLegacy.workspace, schemaVersion: 2 }), /גרסת הנתונים/)
    assert.throws(() => readGoogleCopy({ protocol: 2, revision: 4, savedAt: Timestamp.now(), workspace: { ...decodedLegacy.workspace, schemaVersion: 2 } }), /גרסת הנתונים/)
    const createClient = async (local = normalizePlans({})) => {
      // Separate browser devices must not share the same-tab completion queue.
      const { startScheduleSync } = await server.ssrLoadModule(`/src/scheduleSync.ts?device=${clients.length}`)
      const database = environment.authenticatedContext("sync-emulator").firestore()
      const reference = doc(database, "users", "sync-emulator")
      const client = { local, base: undefined, status: "connecting", database, reference }
      const read = () => ({ version: JSON.stringify(client.local), workspace: structuredClone(client.local), time: null, sync: { uid: "sync-emulator", base: client.base } })
      const sync = startScheduleSync({
        uid: "sync-emulator", read, prepare: value => value,
        accept: async (expected, copy, apply, active) => {
          if (!active() || expected.version !== read().version) return false
          if (apply) client.local = withLocalNavigation(copy.workspace, client.local)
          client.base = scheduleKey(copy.workspace)
          return true
        },
        exchange: decide => runTransaction(database, async transaction => {
          const raw = (await transaction.get(reference)).data()
          const before = readGoogleCopy(raw)
          const upload = decide(before)
          const after = upload ? { workspace: upload, revision: (before?.revision ?? 0) + 1, savedAt: null } : before
          if (upload) transaction.set(reference, { protocol: 2, revision: after.revision, savedAt: serverTimestamp(), workspace: JSON.parse(JSON.stringify(upload)) })
          return { before, after }
        }),
        status: status => { client.status = status },
      })
      const unsubscribe = onSnapshot(reference, { includeMetadataChanges: true }, snapshot => {
        if (!snapshot.metadata.fromCache && !snapshot.metadata.hasPendingWrites) sync.schedule(0)
      })
      client.sync = sync
      client.stop = () => { sync.stop(); unsubscribe() }
      clients.push(client)
      return client
    }
    const first = await createClient(normalizePlans({ courses: { "2026a": [{ id: "12345678", groups: ["01"] }] } }))
    await until(() => first.status === "synced")
    const second = await createClient()
    await until(() => second.status === "synced")
    assert.equal(scheduleKey(second.local), scheduleKey(first.local))

    first.local.plans[0].name = "First device edit"
    first.sync.schedule(0)
    await until(() => second.local.plans[0].name === "First device edit")
    await until(() => first.status === "synced" && second.status === "synced")

    await disableNetwork(first.database)
    first.local.plans[0].name = "Offline edit"
    first.sync.schedule(0)
    // disableNetwork suspends listeners; transaction RPCs may still reach the emulator.
    // Rejected offline requests and reload persistence are checked by the controller tests.
    await new Promise(resolve => setTimeout(resolve, 100))
    assert.equal(first.local.plans[0].name, "Offline edit")
    await enableNetwork(first.database)
    first.sync.schedule(0)
    await until(() => second.local.plans[0].name === "Offline edit")
    await until(() => first.status === "synced" && second.status === "synced")

    first.local.theme = "google"
    second.local.plans[0].name = "Independent edit"
    first.sync.schedule(0)
    second.sync.schedule(0)
    await until(() => clients.every(client => client.status === "synced" &&
      client.local.theme === "google" && client.local.plans[0].name === "Independent edit"))
    assert.equal(scheduleKey(first.local), scheduleKey(second.local))

    first.local.plans[0].name = "Concurrent A"
    second.local.plans[0].name = "Concurrent B"
    first.sync.schedule(0)
    second.sync.schedule(0)
    await until(() => clients.some(client => client.status === "conflict"))
    assert.equal(first.local.plans[0].name, "Concurrent A")
    assert.equal(second.local.plans[0].name, "Concurrent B")

    const before = clients.map(client => structuredClone(client.local))
    await environment.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), "users", "sync-emulator"), { protocol: 2, revision: 100, savedAt: serverTimestamp(), workspace: { plans: [] } }))
    await until(() => clients.every(client => client.status === "error"))
    assert.deepEqual(clients.map(client => client.local), before)
    clients.forEach(client => { client.status = "connecting" })
    await environment.withSecurityRulesDisabled(async context => setDoc(doc(context.firestore(), "users", "sync-emulator"), {
      protocol: 2, revision: 101, savedAt: serverTimestamp(), workspace: { ...normalizePlans({}), schemaVersion: 2 },
    }))
    await until(() => clients.every(client => client.status === "error"))
    assert.deepEqual(clients.map(client => client.local), before)
    assert.equal((await getDoc(first.reference)).data().workspace.schemaVersion, 2)
  } finally {
    clients.forEach(client => client.stop())
    await environment.cleanup()
    await server.close()
  }
})
