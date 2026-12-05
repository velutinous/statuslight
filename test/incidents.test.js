import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyHistory, record, incidents, plainDuration, uptimeOver, monitoringSince, reason, KEEP_INCIDENTS } from "../lib/history.js";
import { atomFeed } from "../lib/feed.js";

const A = { name: "A", url: "https://a.test" };
const B = { name: "B", url: "https://b.test" };
const at = (iso) => new Date(iso);
const up = (site) => ({ ...site, ok: true, ms: 100, status: 200 });
const down = (site, extra = { status: 503 }) => ({ ...site, ok: false, ms: 50, status: 0, ...extra });
/** Run a sequence of checks 15 minutes apart, starting at 10:00. Each step is a list of results. */
const run = (steps, start = "2026-12-05T10:00:00Z") => steps.reduce((h, results, i) => record(h, results, new Date(at(start).getTime() + i * 900000)), emptyHistory());

test("no failures means no incidents", () => {
  const h = run([[up(A)], [up(A)]]);
  assert.deepEqual(h.sites[A.url].incidents, []);
  assert.deepEqual(incidents(h), []);
});

test("an incident opens at the first failed check and closes when the site answers again", () => {
  const h = run([[up(A)], [down(A)], [down(A)], [up(A)], [up(A)]]);
  const [incident] = incidents(h, at("2026-12-05T12:00:00Z"));
  assert.equal(incident.name, "A");
  assert.equal(incident.ongoing, false);
  assert.equal(incident.failed, 2);
  assert.equal(incident.seconds, 30 * 60);
  assert.equal(incident.reason, "answered with error 503");
  assert.equal(h.sites[A.url].incidents.length, 1, "later passing checks do not reopen or duplicate it");
});

test("an incident that has not ended is ongoing, and its length grows with the clock", () => {
  const h = run([[up(A)], [down(A)]]);
  const [incident] = incidents(h, at("2026-12-05T11:15:00Z"));
  assert.equal(incident.ongoing, true);
  assert.equal(incident.to, null);
  assert.equal(incident.seconds, 60 * 60);
});

test("two separate outages are two incidents, listed newest first across sites", () => {
  const h = run([[down(A), up(B)], [up(A), down(B)], [down(A), up(B)], [up(A), up(B)]]);
  const list = incidents(h);
  assert.deepEqual(list.map((i) => i.name), ["A", "B", "A"]);
  assert.ok(list.every((i) => !i.ongoing));
});

test("old incidents are dropped after 90 days and the list is capped", () => {
  let h = run([[down(A)], [up(A)]], "2026-01-01T00:00:00Z");
  h = record(h, [up(A)], at("2026-06-01T00:00:00Z"));
  assert.deepEqual(h.sites[A.url].incidents, []);
  let flappy = emptyHistory();
  for (let i = 0; i < 2 * (KEEP_INCIDENTS + 10); i++) flappy = record(flappy, [i % 2 ? up(A) : down(A)], new Date(at("2026-12-01T00:00:00Z").getTime() + i * 900000));
  assert.equal(flappy.sites[A.url].incidents.length, KEEP_INCIDENTS);
});

test("a history written before incidents existed still works", () => {
  const old = { updated: "2026-12-05T09:00:00.000Z", sites: { [A.url]: { name: "A", recent: [[1796461200, 1, 90]], days: { "2026-12-05": { up: 1, total: 1, ms: 90 } } } } };
  assert.deepEqual(incidents(old), []);
  const h = record(old, [down(A)], at("2026-12-05T10:00:00Z"));
  assert.equal(h.sites[A.url].incidents.length, 1);
  assert.equal(h.sites[A.url].since, 1796461200, "monitoring is dated from the oldest check on record");
  assert.equal(monitoringSince(h), 1796461200);
});

test("reasons are plain words and never carry raw text from the failing site", () => {
  assert.equal(reason({ status: 404 }), "answered with error 404");
  assert.equal(reason({ status: 0, error: "TimeoutError" }), "did not answer in time");
  assert.equal(reason({ status: 0, error: "ENOTFOUND" }), "address could not be found");
  assert.equal(reason({ status: 0, error: "CERT_HAS_EXPIRED" }), "security certificate problem");
  assert.equal(reason({ status: 0 }), "could not connect");
  assert.equal(reason({ status: 0, error: '<img src=x onerror="alert(1)">' }), "could not connect (imgsrcxonerroralert1)");
});

test("durations read naturally", () => {
  assert.equal(plainDuration(20), "under a minute");
  assert.equal(plainDuration(60), "1 minute");
  assert.equal(plainDuration(25 * 60), "25 minutes");
  assert.equal(plainDuration(3 * 3600), "3 hours");
  assert.equal(plainDuration(3 * 86400), "3 days");
});

test("uptime can be measured over the last 7 or 30 days only", () => {
  const site = { days: { "2026-11-01": { up: 0, total: 10, ms: 0 }, "2026-12-01": { up: 5, total: 10, ms: 0 }, "2026-12-05": { up: 10, total: 10, ms: 0 } } };
  const now = at("2026-12-05T12:00:00Z");
  assert.equal(uptimeOver(site, 1, now), 100);
  assert.equal(uptimeOver(site, 7, now), 75);
  assert.equal(uptimeOver(site, 90, now), 50);
  assert.equal(uptimeOver({ days: {} }, 7, now), null);
});

test("the feed lists incidents and escapes site names", () => {
  const evil = { name: 'Shop <script>&"', url: "https://shop.test/?a=1&b=2" };
  const h = run([[down(evil)], [up(evil)], [down(evil)]]);
  const xml = atomFeed(h, { link: "https://example.github.io/status/", now: at("2026-12-05T11:00:00Z") });
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
  assert.equal((xml.match(/<entry>/g) || []).length, 2);
  assert.ok(!xml.includes("<script>"));
  assert.ok(xml.includes("Shop &lt;script&gt;&amp;&quot; is down"));
  assert.ok(xml.includes("was down for about 15 minutes"));
  assert.ok(xml.includes("https://shop.test/?a=1&amp;b=2@"));
  const ids = [...xml.matchAll(/<entry>\s*<id>([^<]+)<\/id>/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, 2, "every entry has its own id");
});

test("a feed with no incidents is still a valid, empty feed", () => {
  const xml = atomFeed(run([[up(A)]]));
  assert.ok(xml.includes("<feed xmlns=") && xml.includes("</feed>") && !xml.includes("<entry>"));
});
