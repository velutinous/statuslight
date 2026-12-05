#!/usr/bin/env node
// Checks every site in sites.json and writes the updated history and the status page into ./public.
//   node run.js [path-to-previous-history.json]
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { check, validateSites } from "./lib/check.js";
import { emptyHistory, record } from "./lib/history.js";
import { atomFeed } from "./lib/feed.js";

const root = import.meta.dirname;
const sites = validateSites(JSON.parse(readFileSync(join(root, "sites.json"), "utf8")));

let history = emptyHistory();
if (process.argv[2]) {
  try {
    history = JSON.parse(readFileSync(process.argv[2], "utf8"));
  } catch {
    console.log("No earlier history found. Starting fresh.");
  }
}

const results = await Promise.all(sites.map((site) => check(site)));
for (const r of results) console.log(`${r.ok ? "UP  " : "DOWN"} ${String(Math.round(r.ms)).padStart(5)} ms  ${r.name}${r.ok ? "" : `  (${r.error || r.status})`}`);

const out = join(root, "public");
mkdirSync(out, { recursive: true });
const updated = record(history, results);
writeFileSync(join(out, "history.json"), JSON.stringify(updated));
// On GitHub the page address is known, so the feed can link back to it.
const [owner, repo] = (process.env.GITHUB_REPOSITORY || "").split("/");
const link = owner && repo ? `https://${owner.toLowerCase()}.github.io/${repo}/` : "";
writeFileSync(join(out, "feed.xml"), atomFeed(updated, { link }));
copyFileSync(join(root, "site", "index.html"), join(out, "index.html"));
copyFileSync(join(root, "site", "404.html"), join(out, "404.html"));
copyFileSync(join(root, "lib", "history.js"), join(out, "history.js"));
writeFileSync(join(out, ".nojekyll"), "");
