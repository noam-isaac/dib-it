// Keep the reason visible even when later suites push the original error out of the terminal.
export function browserFailureHint(log) {
  if (/listen (?:EPERM|EACCES)\b/.test(log))
    return "Local server permission denied. Use a test environment allowed to listen on localhost."
  if (/listen EADDRINUSE\b/.test(log))
    return "Port in use. Choose an available port and an isolated Vite cache."
  if (/browserType\.launch: Executable doesn't exist[^\n]*chrom/i.test(log))
    return "Chromium missing. Install it with bunx playwright install chromium."
  if (/strict mode violation:.*resolved to \d+ elements/i.test(log))
    return "Multiple controls matched. Scope the locator to the intended view."
  return ""
}
