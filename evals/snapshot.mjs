// Reproduce defects from the repository's own history. No revision, path or code comes from the model.
import { execFileSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const repo = join(import.meta.dirname, "..")
export async function snapshot(root, revision, makeTools) {
  const dir = mkdtempSync(join(root ?? tmpdir(), "dib-it-source-"))
  const close = () => rmSync(dir, { recursive: true, force: true })
  try {
    const source = execFileSync("git", ["--no-replace-objects", "archive", revision, "src"], {
      cwd: repo,
      maxBuffer: 8 * 1024 * 1024,
      env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: "" },
    })
    execFileSync("tar", ["-xf", "-", "-C", dir], { input: source })
    symlinkSync(join(repo, "node_modules"), join(dir, "node_modules"), "dir")
    const load = (name) => import(join(dir, "src", name + ".ts"))
    return { tools: await makeTools(load, dir), close }
  } catch (error) {
    close()
    throw error
  }
}
