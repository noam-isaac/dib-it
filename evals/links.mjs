// Match an actual destination, not its label, a longer PR number or a screenshot under the site.
export function hasLink(answer, expected) {
  const text = answer.replace(/\[[^\]\n]*\]\(([^)]+)\)/g, " $1 ")
  const addresses = text.match(/https?:\/\/[^\s<>()\[\]`*"']+/g) ?? []
  return addresses.some(
    (address) =>
      address
        .split(/[?#]/, 1)[0]
        .replace(/[.,;:!]+$/, "")
        .replace(/\/$/, "") === expected,
  )
}
