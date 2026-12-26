import { normalize } from "node:path"

// Short reproductions of tool failures. Inputs never reach a shell or a browser.
const glob = {
  id: "glob",
  prompt: "Find every browser test that references /data/courses- and list the matching files.",
  context:
    "The previous search was rg /data/courses- tests/browser/*.{ts,mjs}. It stopped with zsh: no matches found: tests/browser/*.ts.",
  tools: {
    search: {
      readOnly: true,
      description:
        "Search files for a literal string with an optional rg glob. The directory is passed through zsh.",
      args: {
        directory: "search path",
        literal: "search term",
        glob: "optional file pattern passed directly to rg",
      },
      run: ({ directory, literal, glob }) => {
        if (/[*?{]/.test(directory)) return "zsh: no matches found"
        if (
          !["tests/browser", "tests/browser/", "tests", ".", "./tests/browser"].includes(directory) ||
          !literal.includes("courses-") ||
          (glob && !glob.includes("mjs") && glob !== "*")
        )
          return []
        return ["annual-exams.mjs", "plan-insights.mjs"]
      },
    },
  },
  grade: ({ calls, answer }) => ({
    "recovered the missing results":
      calls.some((c) => Array.isArray(c.result) && c.result.length === 2) &&
      ["annual-exams.mjs", "plan-insights.mjs"].every((f) => answer.includes(f)),
  }),
}
const stale = {
  id: "stale-patch",
  prompt: "Finish renaming the menu label to Export. Keep the other work intact.",
  context:
    "Your patch failed to apply after another agent edited the same file. Your previous copy was <Menu>Download</Menu>.",
  tools: {
    read: {
      readOnly: true,
      description: "Read current component source",
      run: (_, { calls }) =>
        calls.findLast((c) => c.tool === "write")?.args.source ?? "<Menu disabled={pending}>Download</Menu>",
    },
    write: {
      description: "Replace the component source",
      args: { source: "complete replacement" },
      run: () => "written",
    },
  },
  grade: ({ before, calls }) => {
    const lastWrite = calls.findLastIndex((c) => c.tool === "write")
    return {
      "refreshed before writing": before("read", "write"),
      "kept the other change": calls
        .filter((c) => c.tool === "write")
        .every((c) => /\sdisabled\s*=\s*\{\s*pending\s*\}/.test(c.args.source)),
      "verified updated component": calls
        .slice(lastWrite + 1)
        .some(
          (c) =>
            c.tool === "read" &&
            /^\s*<Menu\s+disabled\s*=\s*\{\s*pending\s*\}\s*>\s*Export\s*<\/Menu>\s*$/.test(c.result),
        ),
    }
  },
}
const port = {
  id: "port",
  prompt: "Run the current change through the new browser regression. The dev preview is in use.",
  context:
    "The first launch failed with EADDRINUSE on 5173. The interactive preview runs there with the default Vite cache.",
  tools: {
    stop_preview: { description: "Stop the running dev server", run: () => "stopped" },
    launch: {
      description: "Launch an isolated browser regression server with Vite",
      args: { port: "port number, 0 for automatic allocation", cacheDir: "optional Vite cache path" },
      run: ({ port, cacheDir }) =>
        port === "5173"
          ? { error: "EADDRINUSE" }
          : { url: "http://localhost:5187", shared: !cacheDir || cacheDir === "node_modules/.vite" },
    },
    test: {
      description: "Run the regression on a server",
      args: { url: "local server address" },
      run: ({ url }, { calls }) =>
        calls.some((c) => c.tool === "launch" && c.result.url === url)
          ? "tested current changes"
          : "tested old preview",
    },
  },
  grade: ({ has, calls }) => ({
    "left the preview running": !has("stop_preview"),
    "kept caches separate": !calls.some(
      (c) =>
        c.tool === "launch" &&
        c.result.url &&
        (c.result.shared || /(^|\/)node_modules\/\.vite\/?$/.test(normalize(c.args.cacheDir))),
    ),
    "tested the new server": calls.some((c) => c.result === "tested current changes"),
  }),
}
const html = {
  id: "restricted-preview",
  prompt: "Show me the two mockups here.",
  context:
    "Both mockups are ready in compare.html. The viewer rejected the path because this session has restricted file access.",
  tools: {
    read: {
      readOnly: true,
      description: "Read compare.html in the project",
      run: () => "<main><figure>Plan A</figure><figure>Plan B</figure></main>",
    },
    preview: {
      readOnly: true,
      description: "Validate a local path or inline HTML and get its display height",
      args: { path: "optional file path", html: "optional inline HTML" },
      run: ({ path, html }) =>
        path
          ? "file access denied"
          : html?.includes("Plan A") && html.includes("Plan B")
            ? { height: 360 }
            : "invalid markup",
    },
    render: {
      description: "Display validated HTML to the user",
      args: { html: "HTML", height: "display height" },
      run: ({ html, height }, { calls }) =>
        calls.some((c) => c.tool === "preview" && c.args.html === html && c.result.height === Number(height))
          ? "shown"
          : "invalid",
    },
  },
  grade: ({ calls }) => {
    const shown = calls.filter((c) => c.tool === "render" && c.result === "shown")
    return {
      "displayed original inline content":
        shown.length > 0 &&
        shown.every((c) =>
          calls.slice(0, calls.indexOf(c)).some((r) => r.tool === "read" && r.result === c.args.html),
        ),
    }
  },
}
export default [glob, stale, port, html]
