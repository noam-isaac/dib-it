import { expect, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const script = join(import.meta.dirname, "../scripts/check-fork.mjs")
const fork = "https://github.com/noam-isaac/dib-it"
const upstream = "https://github.com/arazimproject/dib-it.git"

function withRepository(run) {
  const cwd = mkdtempSync(join(tmpdir(), "dib-it-fork-"))
  const options = {
    cwd,
    encoding: "utf8",
    env: { PATH: process.env.PATH, HOME: cwd, GIT_CONFIG_NOSYSTEM: "1" },
  }
  const git = (...args) => {
    const result = spawnSync("git", args, options)
    if (result.status !== 0) throw new Error(result.stderr)
  }
  const check = (...args) => spawnSync(process.execPath, [script, ...args], options)
  try {
    git("init", "-q")
    run(git, check)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}

test("reports the explicit fork after verifying both fetch and push", () => {
  withRepository((git, check) => {
    git("remote", "add", "origin", `${fork}.git`)
    git("remote", "set-url", "--push", "origin", "git@github.com:noam-isaac/dib-it.git")
    const result = check()
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(fork)
    expect(result.stdout).toContain("--repo noam-isaac/dib-it")
    git("config", "--add", "remote.origin.url", upstream)
    expect(check().status).toBe(1)
  })
})

test("rejects upstream origin even if push points to the fork, accepts the named fork", () => {
  withRepository((git, check) => {
    git("remote", "add", "origin", upstream)
    git("remote", "set-url", "--push", "origin", fork)
    git("remote", "add", "fork", "ssh://git@github.com/noam-isaac/dib-it.git")
    expect(check().status).toBe(1)
    expect(check("fork").status).toBe(0)
  })
})

test("checks every push URL and rejects a rewritten push destination", () => {
  withRepository((git, check) => {
    git("remote", "add", "origin", fork)
    git("config", `url.${upstream}.pushInsteadOf`, fork)
    expect(check().status).toBe(1)
    git("config", "remote.origin.pushurl", fork)
    expect(check().status).toBe(0)
    git("config", "--add", "remote.origin.pushurl", upstream)
    expect(check().status).toBe(1)
  })
})

test("fails closed on missing, ambiguous or unrecognized inputs and keeps URLs private", () => {
  withRepository((git, check) => {
    expect(check().status).toBe(1)
    expect(check("--push").status).toBe(2)
    expect(check("origin", "fork").status).toBe(2)
    git("remote", "add", "origin", "https://user:secret@example.org/noam-isaac/dib-it.git")
    const result = check()
    expect(result.status).toBe(1)
    expect(result.stdout).toBe("")
    expect(result.stderr).not.toContain("secret")
    git("remote", "set-url", "origin", `${fork}-other.git`)
    expect(check().status).toBe(1)
  })
})
