import { describe, expect, it } from "vitest";
import { buildIcs, escapeIcsText, foldIcsLine, isValidIsoDate } from "@/lib/ics";

const NOW = new Date("2026-02-01T15:04:05.000Z");

const BASE_DEADLINE = {
  id: "d_deadline_1",
  title: "Send the signed response",
  date: "2026-03-01",
  timeText: "before 5:00 PM",
  letterId: "l_letter_1",
};

function unfold(ics: string): string {
  return ics.replace(/\r\n /g, "");
}

function physicalLines(ics: string): string[] {
  expect(ics.endsWith("\r\n")).toBe(true);
  return ics.slice(0, -2).split("\r\n");
}

describe("ics helpers", () => {
  it("escapes backslashes, commas, semicolons, and newlines", () => {
    expect(escapeIcsText("Tax, notice; back\\slash\nnext")).toBe(
      "Tax\\, notice\\; back\\\\slash\\nnext",
    );
    expect(escapeIcsText("line one\r\nline two\rline three")).toBe(
      "line one\\nline two\\nline three",
    );
  });

  it("validates real calendar dates", () => {
    expect(isValidIsoDate("2026-03-01")).toBe(true);
    expect(isValidIsoDate("2028-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("2026-13-01")).toBe(false);
    expect(isValidIsoDate("2026-00-10")).toBe(false);
    expect(isValidIsoDate("2026-3-1")).toBe(false);
    expect(isValidIsoDate("not-a-date")).toBe(false);
    expect(isValidIsoDate("")).toBe(false);
  });

  it("folds long lines at 75 octets without splitting UTF-8 characters", () => {
    const line = `SUMMARY:${"Café notice, ".repeat(20)}`;
    const folded = foldIcsLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    for (const part of parts) {
      expect(Buffer.byteLength(part, "utf8")).toBeLessThanOrEqual(75);
    }
    for (const continuation of parts.slice(1)) {
      expect(continuation.startsWith(" ")).toBe(true);
    }
    expect(unfold(folded)).toBe(line);
    expect(Buffer.from(folded, "utf8").toString("utf8")).toBe(folded);
  });
});

describe("buildIcs", () => {
  it("builds a valid all-day VEVENT with CRLF endings, UTC stamp, and next-day DTEND", () => {
    const ics = buildIcs(BASE_DEADLINE, {
      now: NOW,
      documentType: "IRS CP2000 notice",
      letterUrl: "https://plainletter.app/app/letters/l_letter_1",
    });
    const lines = physicalLines(ics);
    const logical = unfold(ics).split("\r\n");

    expect(lines[0]).toBe("BEGIN:VCALENDAR");
    expect(lines).toContain("VERSION:2.0");
    expect(logical.some((line) => line.startsWith("PRODID:"))).toBe(true);
    expect(lines).toContain("BEGIN:VEVENT");
    expect(lines).toContain("END:VEVENT");
    expect(lines[lines.length - 1]).toBe("END:VCALENDAR");
    expect(lines).toContain("UID:d_deadline_1@plainletter.app");
    expect(lines).toContain("DTSTAMP:20260201T150405Z");
    expect(lines).toContain("DTSTART;VALUE=DATE:20260301");
    expect(lines).toContain("DTEND;VALUE=DATE:20260302");
    expect(logical).toContain("SUMMARY:Deadline: Send the signed response");

    const description = logical.find((line) => line.startsWith("DESCRIPTION:"));
    expect(description).toBeDefined();
    expect(description).toContain("IRS CP2000 notice");
    expect(description).toContain(
      "https://plainletter.app/app/letters/l_letter_1",
    );
    expect(description).toContain("before 5:00 PM");
    expect(description).toContain(
      "PlainLetter explains documents. It is not legal\\, medical\\, or tax advice.",
    );

    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("escapes special characters in the title and description", () => {
    const ics = buildIcs(
      {
        id: "d_special",
        title: "Tax, notice; back\\slash\nnext line",
        date: "2026-12-31",
        timeText: null,
        letterId: "",
      },
      { now: NOW, documentType: "Notice, official; copy" },
    );
    const logical = unfold(ics).split("\r\n");
    const summary = logical.find((line) => line.startsWith("SUMMARY:"));
    expect(summary).toBe(
      "SUMMARY:Deadline: Tax\\, notice\\; back\\\\slash\\nnext line",
    );
    expect(logical).toContain("DTSTART;VALUE=DATE:20261231");
    expect(logical).toContain("DTEND;VALUE=DATE:20270101");
    const description = logical.find((line) => line.startsWith("DESCRIPTION:"));
    expect(description).toContain("Notice\\, official\\; copy");
    expect(description).toContain("Tax\\, notice\\; back\\\\slash\\nnext line");
  });

  it("handles leap year dates and wraps long lines at 75 octets or fewer", () => {
    const longTitle = `Ask about the duplicate hospital charge, reference ${"A".repeat(120)}`;
    const ics = buildIcs(
      {
        id: "d_long",
        title: longTitle,
        date: "2028-02-28",
        timeText: "by noon",
        letterId: null,
      },
      {
        now: NOW,
        documentType: "Hospital bill, itemized statement",
        letterUrl: `https://plainletter.app/app/letters/${"l".repeat(60)}`,
      },
    );
    expect(unfold(ics)).toContain("DTSTART;VALUE=DATE:20280228");
    expect(unfold(ics)).toContain("DTEND;VALUE=DATE:20280229");

    for (const line of physicalLines(ics)) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(Buffer.from(ics, "utf8").toString("utf8")).toBe(ics);
    expect(unfold(ics)).toContain(
      `SUMMARY:Deadline: ${longTitle.replace(/,/g, "\\,")}`,
    );
  });

  it("rejects invalid dates", () => {
    expect(() =>
      buildIcs({ id: "d_bad", title: "Bad", date: "2026-02-30" }, { now: NOW }),
    ).toThrow(/Invalid deadline date/);
  });
});
