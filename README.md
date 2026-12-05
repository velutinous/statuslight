<h1 align="center">🟢 statuslight</h1>

<p align="center">
  <b>An uptime and speed monitor with a public status page, run entirely by GitHub.</b><br>
  No servers, no accounts, no monthly bill. Fork it, list your sites, done.
</p>

<p align="center">
  <a href="https://github.com/velutinous/statuslight/actions/workflows/test.yml"><img src="https://github.com/velutinous/statuslight/actions/workflows/test.yml/badge.svg" alt="Tests" /></a>
  <a href="https://github.com/velutinous/statuslight/actions/workflows/check.yml"><img src="https://github.com/velutinous/statuslight/actions/workflows/check.yml/badge.svg" alt="Checks" /></a>
  <img src="https://img.shields.io/badge/dependencies-0-2CB67D" alt="Zero dependencies" />
  <img src="https://img.shields.io/badge/license-MIT-7F5AF0" alt="MIT license" />
</p>

<p align="center">
  <a href="https://velutinous.github.io/statuslight/"><b>See the live status page →</b></a>
</p>

<p align="center">
  <img src="docs/preview.png" alt="A status page showing three sites, their uptime over 7 and 90 days, daily history, response times and a list of incidents" width="760" />
  <br><sub>Example rendered with sample data. The live page shows real checks.</sub>
</p>

---

## Why

Customers notice an outage before you do, and "is it down or is it just me?" is a bad question to be asked. Hosted status pages solve this, but they cost money every month and are one more account to manage.

`statuslight` gives you the same thing for free. A scheduled GitHub Action checks your sites about every 15 minutes, and GitHub Pages hosts the result as a clean public page.

## What you get

- **A public status page** with a clear headline: all systems operational, some systems down, or major outage
- **90 days of history** for each site, one bar per day
- **Uptime over the last 7 and 90 days, and average response time** for each site
- **An incident history.** Every outage is recorded with when it started, about how long it lasted and why the check failed (an error code, a timeout, a certificate problem), in plain words.
- **An incident feed** (`feed.xml`, Atom) that customers or colleagues can follow in a feed reader
- **A response-time chart** of recent checks
- **No false alarms from blips.** A site counts as down only after two failed attempts in a row.
- **A tidy repository.** History lives on a separate branch as a single commit, so your main branch stays clean.

## Set it up in three steps

1. **Fork this repository** (or use it as a template).
2. **Edit [`sites.json`](sites.json)** to list what you want to watch:

   ```json
   [
     { "name": "Website", "url": "https://example.com" },
     { "name": "API", "url": "https://api.example.com/health" }
   ]
   ```

3. **Turn on GitHub Pages.** In the repository, go to **Settings → Pages**, choose **Deploy from a branch**, and pick the `gh-pages` branch. It appears after the first check has run, which takes about a minute.

Your status page is then live at `https://<your-username>.github.io/statuslight/`.

In a fork, GitHub keeps scheduled workflows off until you open the **Actions** tab and enable them.

## How it works

```
sites.json ──► GitHub Action (every ~15 min) ──► history.json ──► status page on GitHub Pages
```

- Each run requests every site once, follows redirects, and waits up to 10 seconds. A status below 400 counts as up.
- Results are folded into `history.json`: the last 200 checks, a daily summary for 90 days and the incidents of the last 90 days, per site.
- An incident opens at the first failed check and closes at the first check that passes again. Its length is therefore accurate to about one gap between checks, and the page says "about".
- The page and the data are published to the `gh-pages` branch, replacing the previous commit.

## Good to know

- GitHub runs scheduled workflows on a best-effort basis, so checks can arrive late when GitHub is busy. In practice a 15-minute schedule often runs closer to once an hour. This suits a public status page. It does not replace an alerting system that must wake someone at 3am.
- Checks come from GitHub's servers, so response times show how the site performs from there, not from your customers' location.
- On a public repository this uses no paid minutes. On a private one it counts against your Actions allowance.
- Only monitor sites you run or have permission to check.

## Development

```bash
npm test                 # the history logic and the checker, with no network needed
npm run check            # check the sites in sites.json and build ./public
```

## License

[MIT](LICENSE). If it saved you a subscription, a ⭐ helps other people find it.
