/**
 * History is plain data, and every function here is pure, so the whole
 * record-keeping side can be tested without a network or a clock.
 *
 * history = {
 *   updated: ISO time of the last run,
 *   sites: {
 *     [url]: {
 *       name,
 *       recent: [[epochSeconds, ok ? 1 : 0, milliseconds], ...]  // newest last
 *       days:   { "2026-12-05": { up, total, ms } }              // ms = sum of response times of successful checks
 *       incidents: [{ from, to, failed, reason }]                // epoch seconds; to is null while it is still down
 *       since: epochSeconds of the first check ever recorded
 *     }
 *   }
 * }
 */

export const KEEP_RECENT = 200;
export const KEEP_DAYS = 90;
export const KEEP_INCIDENTS = 50;

const day = (date) => date.toISOString().slice(0, 10);

export function emptyHistory() {
  return { updated: null, sites: {} };
}

/** Fold one round of check results into the history. Returns a new object. */
export function record(history, results, now = new Date()) {
  const next = { updated: now.toISOString(), sites: {} };
  const today = day(now);
  const cutoff = day(new Date(now.getTime() - (KEEP_DAYS - 1) * 86400000));

  for (const result of results) {
    const before = history?.sites?.[result.url] ?? { recent: [], days: {} };
    const seconds = Math.floor(now.getTime() / 1000);
    const recent = [...before.recent, [seconds, result.ok ? 1 : 0, Math.round(result.ms)]].slice(-KEEP_RECENT);

    const days = {};
    for (const [date, stats] of Object.entries(before.days)) if (date >= cutoff) days[date] = stats;
    const d = days[today] ?? { up: 0, total: 0, ms: 0 };
    days[today] = { up: d.up + (result.ok ? 1 : 0), total: d.total + 1, ms: d.ms + (result.ok ? Math.round(result.ms) : 0) };

    // An incident opens at the first failed check and closes at the first check that passes again.
    let incidents = (before.incidents ?? []).filter((i) => i.to === null || i.to >= seconds - KEEP_DAYS * 86400).map((i) => ({ ...i }));
    const open = incidents.find((i) => i.to === null);
    if (!result.ok && open) open.failed += 1;
    else if (!result.ok) incidents.push({ from: seconds, to: null, failed: 1, reason: reason(result) });
    else if (open) open.to = seconds;
    incidents = incidents.slice(-KEEP_INCIDENTS);

    // Histories written before incidents existed have no "since": fall back to their oldest check.
    const since = before.since ?? before.recent[0]?.[0] ?? seconds;
    next.sites[result.url] = { name: result.name, recent, days, incidents, since };
  }
  // Sites removed from sites.json drop out of the history on the next run.
  return next;
}

/** Why a check failed, in a few plain words. Only ever built from a status number or a short error code. */
export function reason(result) {
  if (result.status >= 400) return `answered with error ${result.status}`;
  const code = String(result.error ?? "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 40);
  if (code === "TimeoutError" || code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") return "did not answer in time";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "address could not be found";
  if (code === "ECONNREFUSED" || code === "ECONNRESET") return "refused the connection";
  if (/^CERT_|_CERT|SSL|TLS/.test(code)) return "security certificate problem";
  return code ? `could not connect (${code})` : "could not connect";
}

/**
 * Every incident across all sites, newest first.
 * `seconds` is how long it lasted (so far, if `ongoing`). Because checks are minutes apart,
 * that is accurate to about one gap between checks, not to the second.
 */
export function incidents(history, now = new Date()) {
  const current = Math.floor(now.getTime() / 1000);
  const list = [];
  for (const [url, site] of Object.entries(history?.sites ?? {})) {
    for (const i of site.incidents ?? []) list.push({ url, name: site.name, from: i.from, to: i.to, ongoing: i.to === null, seconds: (i.to ?? current) - i.from, failed: i.failed, reason: i.reason });
  }
  return list.sort((a, b) => b.from - a.from);
}

/** "under a minute", "25 minutes", "3 hours", "2 days": a duration in plain words. */
export function plainDuration(seconds) {
  const minutes = Math.round(seconds / 60);
  if (minutes < 1) return "under a minute";
  if (minutes < 90) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.round(hours / 24)} days`;
}

/** Uptime over the last `count` days only (today included), or null if there were no checks in that time. */
export function uptimeOver(site, count, now = new Date()) {
  const cutoff = day(new Date(now.getTime() - (count - 1) * 86400000));
  let up = 0;
  let total = 0;
  for (const [date, d] of Object.entries(site?.days ?? {})) {
    if (date < cutoff) continue;
    up += d.up;
    total += d.total;
  }
  return total ? Math.round((up / total) * 10000) / 100 : null;
}

/** When monitoring began, across all sites, as epoch seconds, or null. */
export function monitoringSince(history) {
  const starts = Object.values(history?.sites ?? {}).map((s) => s.since ?? s.recent?.[0]?.[0]).filter(Number.isFinite);
  return starts.length ? Math.min(...starts) : null;
}

/** Uptime over the days on record, as a percentage with two decimals, or null if there is no data. */
export function uptime(site) {
  let up = 0;
  let total = 0;
  for (const d of Object.values(site?.days ?? {})) {
    up += d.up;
    total += d.total;
  }
  return total ? Math.round((up / total) * 10000) / 100 : null;
}

/** Average response time of successful checks, in milliseconds, or null. */
export function averageMs(site) {
  let ms = 0;
  let up = 0;
  for (const d of Object.values(site?.days ?? {})) {
    ms += d.ms;
    up += d.up;
  }
  return up ? Math.round(ms / up) : null;
}

/** "up", "down", or "unknown" from the latest check. */
export function currentState(site) {
  const last = site?.recent?.at(-1);
  if (!last) return "unknown";
  return last[1] ? "up" : "down";
}

/** One entry per day for the last `count` days, oldest first: "up", "partial", "down" or "none". */
export function dayBars(site, now = new Date(), count = KEEP_DAYS) {
  const bars = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = day(new Date(now.getTime() - i * 86400000));
    const d = site?.days?.[date];
    const state = !d || !d.total ? "none" : d.up === d.total ? "up" : d.up === 0 ? "down" : "partial";
    bars.push({ date, state, up: d?.up ?? 0, total: d?.total ?? 0 });
  }
  return bars;
}

export function overall(history) {
  const states = Object.values(history?.sites ?? {}).map(currentState);
  if (!states.length || states.every((s) => s === "unknown")) return "unknown";
  const down = states.filter((s) => s === "down").length;
  if (down === 0) return "operational";
  return down === states.length ? "outage" : "degraded";
}
