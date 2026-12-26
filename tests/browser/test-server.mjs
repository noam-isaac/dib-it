import { mkdtemp, rm } from "node:fs/promises"

// Only suites using the default configuration can borrow the runner's server.
// Plugin overrides (including the synthetic Firebase clients) always get their own.
export async function testServer(config) {
  if (!config && process.env.DIBIT_SUITE_PORT) {
    return { url: `http://127.0.0.1:${Number(process.env.DIBIT_SUITE_PORT)}`, close() {} }
  }

  return startServer(config)
}

export async function startServer(config) {
  const { createServer } = await import("vite")
  const cacheDir = await mkdtemp("node_modules/.vite-browser-")
  let server
  async function close() {
    await server?.close()
    await rm(cacheDir, { recursive: true, force: true })
  }

  try {
    server = await createServer({
      ...(config ?? { define: { "import.meta.env.VITE_ENABLE_GOOGLE_SYNC": '"false"' } }),
      cacheDir,
      server: { host: "127.0.0.1", port: 0 },
    })
    await server.listen()
    const port = server.httpServer.address().port
    return { url: `http://127.0.0.1:${port}`, port, close }
  } catch (error) {
    await close()
    throw error
  }
}
