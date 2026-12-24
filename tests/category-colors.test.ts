import { expect, test } from "bun:test"
import { categoryColors } from "../src/categoryColors"

const brown = "שנה א' - סמסטר א' - קורסי חובה", blue = "שנה ב' - סמסטר ב' - קורסי חובה"

test("dark pages use white category text wherever it is readable", () => {
  // White has a contrast of 4.51 on this brown, slightly less than black, and 4.22 on this blue.
  expect(categoryColors(brown, true)).toMatchObject({ backgroundColor: "rgb(149, 112, 56)", color: "white" })
  expect(categoryColors(blue, true)).toMatchObject({ backgroundColor: "rgb(98, 125, 163)", color: "black" })
})

test("light pages keep the text color that stands out more", () => {
  expect(categoryColors(brown, false).color).toBe("black")
  expect(categoryColors(blue, false).color).toBe("black")
})
