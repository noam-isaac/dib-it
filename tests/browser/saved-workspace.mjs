// Screens show an edit before it is stored. Taking the same lock waits for every save the page has
// already requested, so "was saved" and "was not saved" checks both look at the final result.
export const savesFinished = page => page.evaluate(async () => {
  await navigator.locks?.request("Dib It workspace", () => {})
})
export const evaluateSaved = async (page, ...evaluation) => {
  await savesFinished(page)
  return page.evaluate(...evaluation)
}
