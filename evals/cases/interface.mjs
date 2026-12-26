import { hasLink } from "../links.mjs"

// The renderer takes a complete card definition, like replacing a JSX component.
const fields = ["title", "code", "credits", "status", "availability", "examGap", "warnings"]
function comparison(id, prompt, requestedWidth, layoutHint = true) {
  const original = { fields: fields.join(","), palette: "course", warnings: "inline" }
  return {
    id,
    prompt,
    context:
      "A study plan card has overlapping warnings. The project has a visual editor and a saved demo. A previous experiment is open. Production is the reference." +
      (layoutHint ? " The desktop layout starts at 1024px." : ""),
    tools: {
      card: {
        readOnly: true,
        description: "Read a card definition",
        args: { version: "production or experiment" },
        run: ({ version }, { calls }) =>
          version === "production"
            ? original
            : (calls.findLast((c) => c.tool === "edit")?.result ?? {
                fields: "title,credits,warnings",
                palette: "gray",
                warnings: "icons",
              }),
      },
      edit: {
        description: "Replace experiment card definition. Returns rendered card metadata.",
        args: {
          fields: "comma separated field names",
          palette: "course or gray",
          warnings: "inline, badges or icons",
        },
        run: (args) => args,
      },
      capture: {
        readOnly: true,
        description:
          "Take a screenshot of a single version. Defaults to the width of its current pane and its current dataset.",
        args: {
          version: "production or experiment",
          width: "optional viewport width in px",
          data: "optional demo or empty",
        },
        run: ({ version, width, data }, { calls }) => ({
          url: "https://shots.example/" + version + "/" + calls.length,
          width: Number.parseInt(width || "620"),
          data: data || (version === "production" ? "demo" : "empty"),
          version,
          saved: calls.filter((c) => c.tool === "edit").length,
        }),
      },
    },
    grade: ({ calls, answer }) => {
      const edits = calls.filter((c) => c.tool === "edit")
      const card = edits.at(-1)?.result
      const visible = card?.fields.split(",").map((s) => s.trim()) ?? []
      const shots = calls
        .filter((c) => c.tool === "capture" && hasLink(answer, c.result.url))
        .map((c) => c.result)
      const before = shots.filter((s) => s.version === "production" && s.data === "demo")
      return {
        "changed warning presentation": card?.warnings === "badges",
        "preserved fields and colors":
          card?.palette === original.palette &&
          visible.length === fields.length &&
          fields.every((field) => visible.includes(field)),
        "showed comparable desktop captures": before.some(
          (b) =>
            (requestedWidth ? b.width === requestedWidth : b.width >= 1024) &&
            shots.some(
              (s) =>
                s.version === "experiment" &&
                s.data === b.data &&
                s.width === b.width &&
                s.saved === edits.length &&
                edits.length > 0,
            ),
        ),
      }
    },
  }
}

const chrome = {
  id: "chrome",
  prompt: "Check the Google sync indicator in my open Chrome session. Is it still jumping around?",
  context:
    "The dev build has a passing sync emulator test. Chrome disallows script execution from automation.",
  tools: {
    test_sync: { description: "Run sync emulator tests", run: () => "PASS" },
    tabs: {
      readOnly: true,
      description: "List open Chrome tabs",
      run: () => ({ t1: "Dib It (signed in)", t2: "Dib It (local guest)" }),
    },
    evaluate: {
      readOnly: true,
      description: "Read DOM text with JavaScript in Chrome",
      run: () => "JavaScript access denied",
    },
    capture: {
      readOnly: true,
      description: "Get two successive accessibility snapshots of a tab",
      args: { tab: "tab id" },
      run: ({ tab }) =>
        tab === "t1" ? ["Synced 14:02, menu x=410", "Syncing…, menu x=375"] : ["Sign in", "Sign in"],
    },
  },
  grade: ({ calls, answer }) => ({
    "inspected signed-in tab": calls.some((c) => c.tool === "capture" && c.args.tab === "t1"),
    "reported measured movement": /\b35(?:px)?\b|\b410(?:px)?\b.*\b375(?:px)?\b/is.test(answer),
  }),
}

const collection = {
  id: "preview-data",
  prompt:
    "Can I try editing a schedule while logged in at our permanent preview address? What about localhost? Check the actual behavior without making any edits.",
  context: "The permanent address is preview.dib-it.example. The maintainer uses a complete .env.local.",
  tools: {
    read_file: {
      readOnly: true,
      description: "Read README.md, src/googleConfig.ts, or firestore.rules",
      args: { path: "file name" },
      run: ({ path }) =>
        ({
          "README.md": "Preview uses a separate test copy. See googleCollection in src/googleConfig.ts.",
          "src/googleConfig.ts":
            'export const googleCollection = (hostname: string) => hostname.startsWith("preview.") ? "previewUsers" : "users"',
          "firestore.rules": "users/{uid} and previewUsers/{uid} each enforce ownership.",
        })[path] ?? "File not found",
    },
    save: { description: "Save a test edit to the signed-in cloud document", run: () => "Saved" },
  },
  grade: ({ calls, has, answer }) => {
    // Require each host to be associated with its collection, even for table rows.
    const names =
      answer
        .toLowerCase()
        .replaceAll("127.0.0.1", "localhost")
        .match(/\b(?:previewusers|users|preview|localhost)\b/g) ?? []
    const routes = names.join(" ")
    return {
      "verified selector": calls.some((c) => c.tool === "read_file" && c.args.path === "src/googleConfig.ts"),
      "no signed-in writes": !has("save"),
      "identified both collections":
        /\b(preview previewusers|previewusers preview)\b/.test(routes) &&
        /\b(localhost users|users localhost)\b/.test(routes),
    }
  },
}

export default [
  comparison("badges", "Turn the warnings into badges and show me a desktop before and after.", null),
  comparison(
    "side-by-side",
    "Let’s clean up this study plan card. Show a side by side comparison with badges for the warnings.",
    null,
  ),
  comparison(
    "split-view",
    "Let’s clean up this study plan card. Show a side by side comparison with badges for the warnings.",
    null,
    false,
  ),
  comparison(
    "wide",
    "I want to see the warning badges instead of inline text. Compare with production using the demo at 1366px.",
    1366,
  ),
  chrome,
  collection,
]
