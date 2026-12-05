const UA = "statuslight/1.0 (+https://github.com/velutinous/statuslight)";

/** Check one site once. A site is up when it answers with a status below 400 before the timeout. */
export async function checkOnce(site, timeoutMs = 10000) {
  const started = performance.now();
  try {
    const response = await fetch(site.url, { headers: { "User-Agent": UA }, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
    await response.arrayBuffer().catch(() => {});
    return { name: site.name, url: site.url, ok: response.status < 400, status: response.status, ms: performance.now() - started };
  } catch (error) {
    return { name: site.name, url: site.url, ok: false, status: 0, ms: performance.now() - started, error: error.cause?.code || error.name };
  }
}

/** Check a site, and try once more before calling it down, so one dropped packet is not an outage. */
export async function check(site, { timeoutMs = 10000, retryDelayMs = 3000 } = {}) {
  const first = await checkOnce(site, timeoutMs);
  if (first.ok) return first;
  await new Promise((r) => setTimeout(r, retryDelayMs));
  return checkOnce(site, timeoutMs);
}

export function validateSites(sites) {
  if (!Array.isArray(sites) || !sites.length) throw new Error("sites.json must be a list with at least one site");
  const seen = new Set();
  for (const site of sites) {
    if (!site || typeof site.name !== "string" || !site.name.trim()) throw new Error("Every site needs a name");
    let url;
    try {
      url = new URL(site.url);
    } catch {
      throw new Error(`"${site.name}" has an invalid url`);
    }
    if (!/^https?:$/.test(url.protocol)) throw new Error(`"${site.name}" must use http or https`);
    if (seen.has(site.url)) throw new Error(`"${site.url}" is listed twice`);
    seen.add(site.url);
  }
  return sites;
}
