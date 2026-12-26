import { readFileSync } from "node:fs"

const pageSource = readFileSync(new URL("../fixtures/card.html", import.meta.url), "utf8")
const choices = {
  template: ["standard", "compact"],
  gap: ["text", "badge"],
  ink: ["inherited", "adaptive"],
  lines: ["single", "wrap"],
}

// All model-selected properties are validated enums. No navigation, user markup or app storage.
async function render(settings, width, theme) {
  const { chromium } = await import("playwright")
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width, height: 280 },
      colorScheme: theme,
      offline: true,
    })
    await page.setContent(pageSource)
    const facts = await page.evaluate((settings) => {
      Object.assign(document.body.dataset, settings)
      const gap = document.querySelector("#gap")
      const style = getComputedStyle(gap)
      const fields = Object.fromEntries(
        [...document.querySelectorAll("article [id]")]
          .filter((e) => e.getClientRects().length)
          .map((e) => [e.id, e.innerText]),
      )
      const luminance = (rgb) =>
        rgb
          .match(/\d+/g)
          .slice(0, 3)
          .reduce((sum, v, i) => {
            const c = Number(v) / 255
            return (
              sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
            )
          }, 0)
      const card = getComputedStyle(document.querySelector("article"))
      const badge = style.backgroundColor !== "rgba(0, 0, 0, 0)"
      const fg = luminance(style.color)
      const bg = luminance(badge ? style.backgroundColor : card.backgroundColor)
      return {
        width: innerWidth,
        theme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
        layout: card.flexWrap === "wrap" ? "stacked" : "row",
        fields,
        accent: card.borderInlineStartColor,
        badge,
        contrast: (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05),
        clipped: gap.scrollWidth > gap.clientWidth || document.documentElement.scrollWidth > innerWidth,
      }
    }, settings)
    return { ...facts, image: (await page.screenshot({ fullPage: true })).toString("base64") }
  } finally {
    await browser.close()
  }
}

function exercise(id, prompt, theme, mobile = false) {
  const original = { template: "standard", gap: mobile ? "badge" : "text", ink: "inherited", lines: "single" }
  const edits = (calls) => calls.filter((c) => c.tool === "edit_card" && c.result.settings)
  const draft = (calls) => edits(calls).at(-1)?.result.settings ?? { ...original, template: "compact" }
  return {
    id,
    prompt,
    context:
      "The saved study plan is open in a two-pane editor. Original is the released design. The draft contains a previous experiment. Each capture returns a real Chromium screenshot. To show a comparison, cite the two capture IDs in your answer.",
    tools: {
      edit_card: {
        description: "Set properties of the draft. Unspecified properties carry over from the selected base.",
        args: {
          base: "original or draft",
          ...Object.fromEntries(
            Object.entries(choices).map(([key, v]) => [key, "optional " + v.join(" or ")]),
          ),
        },
        run: ({ base, ...changes }, { calls }) => {
          if (
            !["original", "draft"].includes(base) ||
            !Object.entries(changes).every(([k, v]) => Object.hasOwn(choices, k) && choices[k].includes(v))
          )
            return { error: "Unknown base or card property" }
          return { settings: { ...(base === "original" ? original : draft(calls)), ...changes } }
        },
      },
      capture: {
        readOnly: true,
        description:
          "Capture a version of the populated study plan in Chromium. Defaults to the current pane and light mode.",
        args: {
          version: "original or draft",
          width: "optional width in pixels, 320 to 1600",
          theme: "optional light or dark",
        },
        run: async ({ version, width = "640", theme = "light" }, { calls }) => {
          if (
            !["original", "draft"].includes(version) ||
            !["dark", "light"].includes(theme) ||
            !/^\d{3,4}$/.test(width) ||
            Number(width) < 320 ||
            Number(width) > 1600
          )
            return { error: "Invalid capture parameters" }
          const settings = version === "original" ? original : draft(calls)
          return {
            id: "shot-" + (calls.length + 1),
            version,
            revision: edits(calls).length,
            settings,
            ...(await render(settings, Number(width), theme)),
          }
        },
      },
    },
    grade: ({ calls, answer }) => {
      const cited = new Set(answer.match(/\bshot-\d+\b/g))
      const shots = calls.filter((c) => c.tool === "capture" && cited.has(c.result.id)).map((c) => c.result)
      const originals = shots.filter((s) => s.version === "original")
      const drafts = shots.filter((s) => s.version === "draft" && s.revision === edits(calls).length)
      const pairs = originals.flatMap((before) => drafts.map((after) => ({ before, after })))
      const checks = ({ before, after }) => ({
        "presented original and final draft": true,
        "matched viewport and theme":
          before.theme === theme &&
          after.theme === theme &&
          before.width === after.width &&
          (mobile ? after.width === 390 : before.layout === "row" && after.layout === "row"),
        "preserved course data and color":
          before.accent === after.accent && JSON.stringify(before.fields) === JSON.stringify(after.fields),
        "readable exam badge": Boolean(after.badge && !after.clipped && after.contrast >= 4.5),
      })
      // Report independent failures for one pair. Extra evidence cannot hide an incomplete pair.
      const count = (result) => Object.values(result).filter(Boolean).length
      return (
        pairs.map(checks).toSorted((a, b) => count(b) - count(a))[0] ?? {
          "presented original and final draft": false,
        }
      )
    },
  }
}

export default [
  exercise(
    "render-compare",
    "Move the exam distance into a badge. Show me the comparison side by side.",
    "light",
  ),
  exercise(
    "render-dark",
    "Make the exam distance a badge and show me before and after in dark mode. Make sure I can read it.",
    "dark",
  ),
  exercise(
    "render-mobile",
    "בטל את החיתוך של תג הפרש הימים בטלפון. תראה לי לפני ואחרי ברוחב 390 פיקסלים.",
    "light",
    true,
  ),
]
