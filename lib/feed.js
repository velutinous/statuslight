import { incidents, plainDuration } from "./history.js";

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const iso = (seconds) => new Date(seconds * 1000).toISOString();

/**
 * An Atom feed of incidents, so people can follow outages in a feed reader.
 * @param {object} history
 * @param {{title?: string, link?: string, now?: Date}} [options] link is the address of the status page, if known
 */
export function atomFeed(history, { title = "Status", link = "", now = new Date() } = {}) {
  const list = incidents(history, now).slice(0, 30);
  const id = link || "urn:statuslight";
  const entries = list.map((i) => {
    const headline = i.ongoing ? `${i.name} is down` : `${i.name} was down for about ${plainDuration(i.seconds)}`;
    const detail = `${i.name} ${i.reason}. ${i.failed} failed check${i.failed === 1 ? "" : "s"} from ${iso(i.from)}${i.ongoing ? ", still failing at the latest check." : ` until it answered again at ${iso(i.to)}.`}`;
    return [
      "  <entry>",
      `    <id>${escape(`${id}#${i.url}@${i.from}`)}</id>`,
      `    <title>${escape(headline)}</title>`,
      `    <updated>${iso(i.to ?? i.from)}</updated>`,
      `    <published>${iso(i.from)}</published>`,
      link ? `    <link href="${escape(link)}"/>` : null,
      `    <content type="text">${escape(detail)}</content>`,
      "  </entry>",
    ].filter(Boolean).join("\n");
  });
  return [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <id>${escape(id)}</id>`,
    `  <title>${escape(title)} incidents</title>`,
    `  <updated>${history?.updated ? new Date(history.updated).toISOString() : now.toISOString()}</updated>`,
    "  <author><name>statuslight</name></author>",
    link ? `  <link href="${escape(link)}"/>` : null,
    ...entries,
    "</feed>",
    "",
  ].filter((line) => line !== null).join("\n");
}
