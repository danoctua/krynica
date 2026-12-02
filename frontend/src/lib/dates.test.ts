import assert from "node:assert/strict";
import test from "node:test";

import { formatEventDate, formatResetDate } from "./dates.ts";

test("formatResetDate formats Belarusian weekday, day, month, and 24h time", () => {
  const formatted = formatResetDate("2026-12-07T00:00:00Z");
  assert.match(formatted, /^панядзелак, 7 снежня, \d{2}:\d{2}$/);
});

test("formatEventDate uses Сёння, Учора, and Belarusian month names", () => {
  const now = new Date();
  const todayIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 14, 5).toISOString();
  assert.equal(formatEventDate(todayIso, now), "Сёння, 14:05");

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 9, 30);
  assert.equal(formatEventDate(yesterday.toISOString(), now), "Учора, 09:30");

  const olderThisYear = new Date(now.getFullYear(), 0, 15, 18, 45);
  if (olderThisYear.toDateString() !== now.toDateString() && olderThisYear.toDateString() !== yesterday.toDateString()) {
    assert.equal(formatEventDate(olderThisYear.toISOString(), now), "15 студзеня, 18:45");
  }

  assert.equal(formatEventDate("2024-03-08T12:15:00Z", now).includes("2024"), true);
});
