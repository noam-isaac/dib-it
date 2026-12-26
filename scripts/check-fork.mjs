import { spawnSync } from "node:child_process"

const repo = "noam-isaac/dib-it"
const target = `https://github.com/${repo}`
const urls = [target, `git@github.com:${repo}`, `ssh://git@github.com/${repo}`]
const [remote = "origin", ...extra] = process.argv.slice(2)

export function isFork(url) {
  return urls.includes(
    url
      .toLowerCase()
      .replace(/\/$/, "")
      .replace(/\.git$/, ""),
  )
}

function checkUrls(...options) {
  // Git resolves insteadOf and pushInsteadOf here, including every push destination.
  const { status, stdout } = spawnSync("git", ["remote", "get-url", "--all", ...options, "--", remote], {
    encoding: "utf8",
  })
  return status === 0 && stdout.replace(/\n$/, "").split("\n").every(isFork)
}

if (import.meta.main) {
  if (extra.length || !/^\w[\w.-]*$/.test(remote)) {
    console.error("Usage: bun scripts/check-fork.mjs [remote]")
    process.exitCode = 2
  } else if (!checkUrls() || !checkUrls("--push")) {
    console.error(`Could not verify every fetch and push URL against ${target}. Stop before writing.`)
    process.exitCode = 1
  } else {
    console.log(`Verified ${remote} fetch and push for ${target}. Use --repo ${repo} explicitly.`)
  }
}
