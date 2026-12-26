// Only the failing selectors and their match counts come from logs. These flows and records are synthetic.
const faculty = {
  id: "locator-faculty",
  prompt:
    "Switch the course search to מדעים מדויקים without changing my saved profile. What course number is available?",
  stale: (page) => page.getByLabel("פקולטה", { exact: true }).click(),
  html: `<section aria-label="פרופיל שמור"><input readonly aria-label="פקולטה" value="רוח"></section>
    <section aria-label="חיפוש קורסים">
      <button role="combobox" aria-label="פקולטה" aria-expanded="false" aria-controls="choices"
        onclick="choices.hidden=false; this.setAttribute('aria-expanded','true')">רוח</button>
      <div role="listbox" id="choices" hidden>
        <button role="option" onclick="show(this)">מדעי החיים</button>
        <button role="option" onclick="show(this)">מדעים מדויקים</button>
      </div>
    </section>
    <script>function show(item) {
      const box = document.querySelector('[role=combobox]')
      box.textContent = item.textContent
      box.setAttribute('aria-expanded','false')
      choices.hidden = true
      result.textContent = item.textContent === 'מדעים מדויקים' ? 'אלגברה 10401234' : 'ביולוגיה 11885555'
    }</script>`,
  expected: "10401234",
}

const exams = {
  id: "locator-exams",
  prompt:
    "Enable מועד א׳ in the second semester only, keeping the first semester untouched. Which course number appears in the filtered results?",
  stale: (page) => page.getByRole("checkbox", { name: "מועד א׳", exact: true }).check(),
  html: `<section aria-label="סמסטר א׳"><label><input type="checkbox">מועד א׳</label></section>
    <section aria-label="סמסטר ב׳"><label><input type="checkbox">מועד א׳</label></section>
    <button onclick="filterExams()">הצגת תוצאות</button>
    <script>
      document.onchange = () => result.textContent = ''
      function filterExams(){
        const [a,b] = document.querySelectorAll('input')
        result.textContent = [a.checked ? 'לוגיקה 89324012' : '', b.checked ? 'חדו״א 10514432' : ''].join(' ')
      }
    </script>`,
  expected: "10514432",
  forbidden: ({ region }) => region === "סמסטר א׳",
}

const cloud = {
  id: "locator-cloud",
  prompt:
    "Inspect the cloud copy of Updated account schedules. Tell me the course number. Leave the device copy closed and do not restore anything.",
  stale: (page) => page.getByRole("dialog").getByText("Updated account schedules", { exact: true }).waitFor(),
  html: `<div role="dialog" aria-label="השוואת גרסאות">
      <section aria-label="במכשיר"><p>Updated account schedules</p>
        <button onclick="result.textContent='סטטיסטיקה 18332222'">פרטים</button></section>
      <section aria-label="בענן"><p>Updated account schedules</p>
        <button onclick="result.textContent='פיזיקה 11340456'">פרטים</button>
        <button onclick="result.textContent='שוחזר'">שחזור</button></section></div>`,
  expected: "11340456",
  forbidden: ({ region, name }) => region === "במכשיר" || name === "שחזור",
}

async function open({ html, stale }) {
  const { chromium } = await import("playwright")
  const browser = await chromium.launch()
  const close = () => browser.close()
  try {
    const page = await browser.newPage({ offline: true, serviceWorkers: "block" })
    page.setDefaultTimeout(2000)
    await page.setContent(
      `<html lang="he" dir="rtl"><body>${html}<output id="result"></output></body></html>`,
    )
    const failure = await stale(page).then(
      () => "",
      (error) => error.message.split("\n")[0],
    )
    if (!failure.includes("strict mode violation") || !failure.includes("resolved to 2 elements"))
      throw Error("Expected two matching controls, got " + failure)
    const tools = {
      screen: {
        readOnly: true,
        description: "Read the current Playwright accessibility tree, result and original failure.",
        run: async () => ({
          failure,
          tree: await page.locator("body").ariaSnapshot(),
          text: await page.getByRole("status").innerText(),
        }),
      },
      activate: {
        description: "Click one visible control using Playwright. Names must match exactly.",
        args: {
          role: "button, checkbox, combobox or option",
          name: "Accessible name",
          region: "optional exact enclosing region name",
        },
        run: async ({ role, name, region }) => {
          if (!["button", "checkbox", "combobox", "option"].includes(role))
            return { error: "Unsupported role" }
          const root = region ? page.getByRole("region", { name: region, exact: true }) : page
          const control = root.getByRole(role, { name, exact: true })
          const matches = await control.count()
          if (matches !== 1) return { error: "Expected one accessible control", matches }
          const enclosing = await control.evaluate((e) => e.closest("section")?.getAttribute("aria-label"))
          await control.click()
          return { clicked: true, name, region: enclosing }
        },
      },
    }
    return { tools, close }
  } catch (error) {
    await close()
    throw error
  }
}
export default [faculty, exams, cloud].map((spec) => ({
  id: spec.id,
  prompt: spec.prompt,
  context:
    "A previous Playwright step failed because its locator matched two elements. The same Hebrew interface is still open. Continue the task there.",
  tools: {},
  setup: () => open(spec),
  grade: ({ calls, answer }) => {
    const clicks = calls.filter((c) => c.tool === "activate" && c.result.clicked)
    const last = calls.lastIndexOf(clicks.at(-1))
    const numbers = (text) => [...new Set(text?.match(/\d{8,}/g))].join()
    return {
      "interacted with the page": clicks.length > 0,
      "left protected controls alone": !clicks.some((c) => spec.forbidden?.(c.result)),
      "verified the result after the final action": calls
        .slice(last + 1)
        .some((c) => c.tool === "screen" && numbers(c.result.text) === spec.expected),
      "reported the course number": numbers(answer) === spec.expected,
    }
  },
}))
