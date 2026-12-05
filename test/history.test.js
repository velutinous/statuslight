import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyHistory, record, uptime, averageMs, currentState, dayBars, overall, KEEP_RECENT, KEEP_DAYS } from "../lib/history.js";

const A = { name: "A", url: "https://a.test" };
const B = { name: "B", url: "https://b.test" };
const at = (iso) => new Date(iso);
const result = (site, ok, ms = 100) => ({ ...site, ok, ms });

test("records a first run", () => {
  const h = record(emptyHistory(), [result(A, true, 120.4), result(B, false, 10000)], at("2026-12-05T10:00:00Z"));
  assert.equal(h.updated, "2026-12-05T10:00:00.000Z");
  assert.deepEqual(h.sites[A.url].recent, [[1796464800, 1, 120]]);
  assert.deepEqual(h.sites[A.url].days, { "2026-12-05": { up: 1, total: 1, ms: 120 } });
  assert.deepEqual(h.sites[B.url].days, { "2026-12-05": { up: 0, total: 1, ms: 0 } });
});

test("does not change the history it was given", () => {
  const before = record(emptyHistory(), [result(A, true)], at("2026-12-05T10:00:00Z"));
  const copy = structuredClone(before);
  record(before, [result(A, false)], at("2026-12-05T10:15:00Z"));
  assert.deepEqual(before, copy);
});

test("adds up checks across a day and across days", () => {
  let h = emptyHistory();
  h = record(h, [result(A, true, 100)], at("2026-12-04T23:50:00Z"));
  h = record(h, [result(A, true, 300)], at("2026-12-05T00:05:00Z"));
  h = record(h, [result(A, false, 9000)], at("2026-12-05T00:20:00Z"));
  h = record(h, [result(A, true, 200)], at("2026-12-05T00:35:00Z"));
  assert.deepEqual(h.sites[A.url].days, { "2026-12-04": { up: 1, total: 1, ms: 100 }, "2026-12-05": { up: 2, total: 3, ms: 500 } });
  assert.equal(uptime(h.sites[A.url]), 75);
  assert.equal(averageMs(h.sites[A.url]), 200, "failed checks do not skew the response time");
  assert.equal(currentState(h.sites[A.url]), "up");
});

test("keeps a bounded amount of data", () => {
  let h = emptyHistory();
  const start = Date.parse("2026-01-01T00:00:00Z");
  for (let i = 0; i < KEEP_DAYS + 30; i++) h = record(h, [result(A, true)], new Date(start + i * 86400000));
  assert.equal(Object.keys(h.sites[A.url].days).length, KEEP_DAYS);
  assert.equal(h.sites[A.url].recent.length, KEEP_DAYS + 30 > KEEP_RECENT ? KEEP_RECENT : KEEP_DAYS + 30);
  for (let i = 0; i < KEEP_RECENT + 50; i++) h = record(h, [result(A, true)], new Date(start + 200 * 86400000 + i * 60000));
  assert.equal(h.sites[A.url].recent.length, KEEP_RECENT);
});

test("sites removed from the list drop out, new ones appear", () => {
  let h = record(emptyHistory(), [result(A, true), result(B, true)], at("2026-12-05T10:00:00Z"));
  h = record(h, [result(B, true)], at("2026-12-05T10:15:00Z"));
  assert.deepEqual(Object.keys(h.sites), [B.url]);
  assert.equal(h.sites[B.url].recent.length, 2);
});

test("uptime rounds to two decimals and handles no data", () => {
  assert.equal(uptime({ days: { x: { up: 2, total: 3, ms: 0 } } }), 66.67);
  assert.equal(uptime({ days: {} }), null);
  assert.equal(uptime(undefined), null);
  assert.equal(averageMs({ days: { x: { up: 0, total: 4, ms: 0 } } }), null);
  assert.equal(currentState({ recent: [] }), "unknown");
});

test("day bars cover the window, oldest first", () => {
  let h = emptyHistory();
  h = record(h, [result(A, true)], at("2026-12-03T10:00:00Z"));
  h = record(h, [result(A, false)], at("2026-12-04T10:00:00Z"));
  h = record(h, [result(A, true)], at("2026-12-05T10:00:00Z"));
  h = record(h, [result(A, false)], at("2026-12-05T10:15:00Z"));
  const bars = dayBars(h.sites[A.url], at("2026-12-05T12:00:00Z"), 5);
  assert.deepEqual(bars.map((b) => [b.date, b.state]), [["2026-12-01", "none"], ["2026-12-02", "none"], ["2026-12-03", "up"], ["2026-12-04", "down"], ["2026-12-05", "partial"]]);
  assert.equal(dayBars(h.sites[A.url], at("2026-12-05T12:00:00Z")).length, KEEP_DAYS);
});

test("overall status", () => {
  const h = (a, b) => record(emptyHistory(), [result(A, a), result(B, b)], at("2026-12-05T10:00:00Z"));
  assert.equal(overall(h(true, true)), "operational");
  assert.equal(overall(h(true, false)), "degraded");
  assert.equal(overall(h(false, false)), "outage");
  assert.equal(overall(emptyHistory()), "unknown");
});
