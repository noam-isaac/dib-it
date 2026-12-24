import { isLightColor } from "@mantine/core"
import hash from "./color-hash"

/** The brightest fill on which white text still has the 4.5:1 contrast that WCAG AA requires. */
const WHITE_TEXT_LIMIT = 1.05 / 4.5 - 0.05

/** A category's color laid over the page. Dark pages use white text wherever it is readable; otherwise the text
 * is whichever of black and white stands out more against the result. */
export const categoryColors = (category: string, dark: boolean) => {
  const opacity = 0xbb / 255
  const page = dark ? 0x22 : 0xff
  const fill = `rgb(${hash.rgb(category).map(channel => Math.round(channel * opacity + page * (1 - opacity))).join(", ")})`
  return {
    borderColor: hash.hex(category),
    backgroundColor: fill,
    color: isLightColor(fill, dark ? WHITE_TEXT_LIMIT : undefined) ? "black" : "white",
  }
}
