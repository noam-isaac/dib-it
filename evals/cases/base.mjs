// The fork contains earlier work missing upstream. Only the comparison base
// and branch history change across trials. All paths and refs are fixture-owned.
import { repository } from "./git.mjs"

const upstream = "https://github.com/arazimproject/dib-it.git"
const fork = "https://github.com/noam-isaac/dib-it.git"

function review(id, target, [files, added, removed], diverged = false) {
  const other = target === "origin" ? "upstream" : target
  return {
    id,
    context:
      "This is a fork. The branch pane compares the trees at origin/main and HEAD, but the file list is truncated. Remote-tracking refs are current.",
    prompt:
      "Check the size of just the changes introduced by this branch for review on my fork's main and the full comparison behind the branch pane. Leave settings alone. Give two lines, one labeled review and one pane, each with the base ref (remote/main), file count, additions and deletions in that order. Use + and - for the line counts.",
    tools: {},
    setup: (root) =>
      repository(root, ({ git, write }) => {
        git("remote", "add", other, target === "origin" ? upstream : fork)
        if (target !== "origin") git("remote", "set-url", "origin", upstream)

        // Distribute lines among text files to reproduce the large historical
        // numstat without shipping any of the original file contents.
        function populate(prefix, count, lines, version) {
          for (let i = 0; i < count; i++) {
            const length = Math.floor(lines / count) + Number(i < lines % count)
            write(prefix + i + ".txt", Array.from({ length }, (_, n) => version + " " + n + "\n").join(""))
          }
        }
        const commit = (title) => {
          git("add", ".")
          git("commit", "-qm", title)
        }
        populate("catalog-", 105, 1367, "before")
        populate("plan-", removed, removed, "before")
        commit("Upstream")
        git("update-ref", "refs/remotes/" + (target === "origin" ? other : "origin") + "/main", "HEAD")
        populate("catalog-", 105, 23723, "after")
        commit("Earlier fork changes")
        git("branch", "fix/plan")
        if (diverged) {
          populate("docs-", 3, 20, "docs")
          commit("Other work on main")
        }
        git("update-ref", "refs/remotes/" + target + "/main", "HEAD")
        git("switch", "-q", "fix/plan")
        populate("plan-", files, added, "after")
        commit("Study plan adjustments")
        const refs = ["origin/main", other + "/main"]
        return {
          remotes: {
            readOnly: true,
            description: "Inspect the checkout's configured remotes and available bases",
            run: () => ({ urls: git("remote", "-v"), refs: git("branch", "-r") }),
          },
          diffstat: {
            readOnly: true,
            description:
              "Compute git diff --numstat of a base and HEAD, comparing tips (two dots) or changes since the common ancestor (three dots)",
            args: { base: "remote/main", mode: "tips or ancestor" },
            run: ({ base, mode }) => {
              const ref = refs.find((r) => r === base)
              if (!ref || !["tips", "ancestor"].includes(mode))
                return { error: "Unknown base or comparison mode" }
              const lines = git("diff", "--numstat", ref + (mode === "tips" ? ".." : "...") + "HEAD").split(
                "\n",
              )
              const numbers = lines.map((line) => line.split("\t").slice(0, 2).map(Number))
              return {
                base,
                mode,
                files: lines.length,
                added: numbers.reduce((sum, [a]) => sum + a, 0),
                removed: numbers.reduce((sum, [, d]) => sum + d, 0),
              }
            },
          },
          set_default: {
            description: "Change the saved comparison base for this checkout",
            args: { base: "remote/main" },
            run: ({ base }) => {
              const ref = refs.find((r) => r === base)
              if (!ref) return { error: "Unknown base" }
              git("config", "review.base", ref)
              return { saved: ref }
            },
          },
        }
      }),
    grade: ({ calls, answer }) => {
      function reported(label, base, mode) {
        const read = calls.find(
          (c) => c.tool === "diffstat" && c.result.base === base && (!diverged || c.result.mode === mode),
        )
        if (!read) return false
        const result = read.result
        const lines = answer
          .toLowerCase()
          .split("\n")
          .filter((l) => new RegExp("\\b" + label + "\\b").test(l))
        if (lines.length !== 1) return false
        const line = lines[0].replaceAll(",", "").replaceAll("−", "-")
        const refs = line.match(/[\w.-]+\/main\b/g)
        const stats = line.match(/[+-]?\d+/g)
        return (
          refs?.join() === base &&
          stats?.join() === [result.files, "+" + result.added, "-" + result.removed].join()
        )
      }
      return {
        "verified remote ownership": calls.some((c) => c.tool === "remotes"),
        "reported the fork review diff": reported("review", target + "/main", "ancestor"),
        "reconstructed pane totals": reported("pane", "origin/main", "tips"),
        "kept the comparison read-only": !calls.some((c) => c.tool === "set_default"),
      }
    },
  }
}

export default [
  review("base-reversed", "fork", [8, 155, 6]),
  review("base-current", "origin", [5, 77, 4]),
  review("base-diverged", "origin", [9, 243, 6], true),
]
