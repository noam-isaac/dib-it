import { describe, expect, test } from "bun:test"
import { findCurrentSemester, hasSemesterStarted } from "../src/currentSemester"

const range = (startDate: string, endDate: string) => ({ startDate: `${startDate} 00:00:00`, endDate: `${endDate} 00:00:00` })
const info = {
  currentSemester: "2026a",
  semesters: {
    "2022b": {},
    "2027b": range("March 3, 2027", "June 27, 2027"),
    "2027a": range("October 18, 2026", "January 18, 2027"),
    "2026b": range("March 15, 2026", "July 3, 2026"),
    "2026a": range("October 26, 2025", "January 25, 2026"),
  },
}
const noon = (day: string) => new Date(`${day}T10:00:00Z`)

describe("current semester", () => {
  test.each([
    ["running, despite a stale feed value", "2026-12-24", "2027a"],
    ["first day", "2026-10-18", "2027a"],
    ["last day", "2027-01-18", "2027a"],
    ["day after the last", "2027-01-19", "2027b"],
    ["between semesters", "2027-02-10", "2027b"],
    ["summer break", "2026-08-15", "2027a"],
    ["before every dated semester", "2025-09-01", "2026a"],
  ])("%s", (_, day, expected) => expect(findCurrentSemester(info, noon(day))).toBe(expected))

  test("days change at midnight in Jerusalem", () => {
    expect(findCurrentSemester(info, new Date("2027-01-18T21:59:00Z"))).toBe("2027a")
    expect(findCurrentSemester(info, new Date("2027-01-18T22:00:00Z"))).toBe("2027b")
    // Daylight-saving time: midnight is at 21:00 UTC.
    expect(findCurrentSemester(info, new Date("2026-07-03T20:59:00Z"))).toBe("2026b")
    expect(findCurrentSemester(info, new Date("2026-07-03T21:00:00Z"))).toBe("2027a")
  })

  test("semesters with missing, malformed or reversed dates are ignored", () => {
    const semesters = {
      "2025a": { startDate: "October 1, 2026 00:00:00" },
      "2025b": { endDate: "January 30, 2027 00:00:00" },
      "2026a": range("soon", "January 18, 2027"),
      "2026b": range("October 1, 2026", "later"),
      "2027b": range("June 27, 2027", "March 3, 2027"),
    }
    expect(findCurrentSemester({ currentSemester: "2024a", semesters }, noon("2026-12-24"))).toBe("2024a")
    expect(findCurrentSemester({ currentSemester: "2024a", semesters: { ...semesters, "2027a": info.semesters["2027a"] } },
      noon("2026-12-24"))).toBe("2027a")
  })

  test("once the dates run out, the later of the last dated semester and the feed value is used", () => {
    expect(findCurrentSemester(info, noon("2027-06-28"))).toBe("2027b")
    expect(findCurrentSemester({ ...info, currentSemester: "2028a" }, noon("2027-06-28"))).toBe("2028a")
    expect(findCurrentSemester({ semesters: info.semesters }, noon("2027-06-28"))).toBe("2027b")
  })

  test("the feed value is used when no semester has dates", () => {
    expect(findCurrentSemester({ currentSemester: "2026a" }, noon("2026-12-24"))).toBe("2026a")
    expect(findCurrentSemester({ currentSemester: "2026a", semesters: { "2026a": {}, "2026b": {} } }, noon("2026-12-24"))).toBe("2026a")
    expect(findCurrentSemester({}, noon("2026-12-24"))).toBeUndefined()
  })
})

describe("started semesters", () => {
  test("the next semester is current between semesters but has not started", () => {
    expect(findCurrentSemester(info, noon("2027-02-10"))).toBe("2027b")
    expect(hasSemesterStarted(info, "2027b", noon("2027-02-10"))).toBe(false)
    expect(hasSemesterStarted(info, "2027b", noon("2027-03-02"))).toBe(false)
    expect(hasSemesterStarted(info, "2027b", noon("2027-03-03"))).toBe(true)
    expect(hasSemesterStarted(info, "2027a", noon("2027-02-10"))).toBe(true)
  })

  test("semesters without a start date are compared with the current one", () => {
    expect(hasSemesterStarted(info, "2022b", noon("2026-12-24"))).toBe(true)
    expect(hasSemesterStarted(info, "2028a", noon("2026-12-24"))).toBe(false)
    expect(hasSemesterStarted({ currentSemester: "2026a" }, "2026a", noon("2026-12-24"))).toBe(true)
    expect(hasSemesterStarted({ currentSemester: "2026a" }, "2026b", noon("2026-12-24"))).toBe(false)
    expect(hasSemesterStarted({}, "2026a", noon("2026-12-24"))).toBe(false)
  })

  test("dated semesters stay started after the feed's dates run out", () => {
    expect(hasSemesterStarted(info, "2027a", noon("2027-08-01"))).toBe(true)
  })
})
