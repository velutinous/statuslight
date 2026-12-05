import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { check, checkOnce, validateSites } from "../lib/check.js";

let server, base, flakyHits = 0;
before(async () => {
  server = http.createServer((req, res) => {
    if (req.url === "/ok") return res.end("fine");
    if (req.url === "/moved") return res.writeHead(302, { Location: "/ok" }).end();
    if (req.url === "/broken") return res.writeHead(500).end("boom");
    if (req.url === "/missing") return res.writeHead(404).end();
    if (req.url === "/flaky") return ++flakyHits === 1 ? res.writeHead(503).end() : res.end("recovered");
    if (req.url === "/slow") return setTimeout(() => res.end("late"), 2000);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});
const site = (path) => ({ name: path, url: base + path });

test("a healthy site is up, with a response time", async () => {
  const r = await checkOnce(site("/ok"));
  assert.equal(r.ok, true);
  assert.equal(r.status, 200);
  assert.ok(r.ms > 0 && r.ms < 5000);
});

test("redirects are followed", async () => assert.equal((await checkOnce(site("/moved"))).ok, true));

test("server errors and missing pages are down", async () => {
  assert.deepEqual([(await checkOnce(site("/broken"))).ok, (await checkOnce(site("/broken"))).status], [false, 500]);
  assert.equal((await checkOnce(site("/missing"))).ok, false);
});

test("a site that does not answer in time is down", async () => {
  const r = await checkOnce(site("/slow"), 200);
  assert.equal(r.ok, false);
  assert.equal(r.status, 0);
});

test("an unreachable site is down, not a crash", async () => {
  const r = await checkOnce({ name: "dead", url: "http://127.0.0.1:1/" });
  assert.equal(r.ok, false);
  assert.ok(r.error);
});

test("one failed attempt is retried before a site is called down", async () => {
  const r = await check(site("/flaky"), { retryDelayMs: 10 });
  assert.equal(r.ok, true);
  assert.equal(flakyHits, 2);
  assert.equal((await check(site("/broken"), { retryDelayMs: 10 })).ok, false);
});

test("sites.json is validated", () => {
  assert.equal(validateSites([{ name: "A", url: "https://a.test" }]).length, 1);
  for (const bad of [[], {}, [{ url: "https://a.test" }], [{ name: "A", url: "nope" }], [{ name: "A", url: "ftp://a.test" }], [{ name: "A", url: "https://a.test" }, { name: "B", url: "https://a.test" }]]) {
    assert.throws(() => validateSites(bad));
  }
});
