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
 *     }
 *   }
 * }
 */

export const KEEP_RECENT = 200;
export const KEEP_DAYS = 90;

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
    const recent = [...before.recent, [Math.floor(now.getTime() / 1000), result.ok ? 1 : 0, Math.round(result.ms)]].slice(-KEEP_RECENT);

    const days = {};
    for (const [date, stats] of Object.entries(before.days)) if (date >= cutoff) days[date] = stats;
    const d = days[today] ?? { up: 0, total: 0, ms: 0 };
    days[today] = { up: d.up + (result.ok ? 1 : 0), total: d.total + 1, ms: d.ms + (result.ok ? Math.round(result.ms) : 0) };

    next.sites[result.url] = { name: result.name, recent, days };
  }
  // Sites removed from sites.json drop out of the history on the next run.
  return next;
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
