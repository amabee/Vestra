// extensions/anime-news/src/source.js
var ORIGIN = "https://www.animenewsnetwork.com";
var FEED = ORIGIN + "/news/rss.xml?ann-edition=us";
function decode(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (_, key) => {
    const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
    if (key[0] !== "#") return named[key.toLowerCase()] ?? _;
    const code = key[1]?.toLowerCase() === "x" ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
    return code > 0 && code <= 1114111 && !(code >= 55296 && code <= 57343) ? String.fromCodePoint(code) : "\uFFFD";
  });
}
function text(value, limit) {
  return decode(String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "").replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, limit);
}
function field(item, name) {
  return new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">", "i").exec(item)?.[1] ?? "";
}
function hash(value) {
  let n = 2166136261;
  for (let i = 0; i < value.length; i++) {
    n ^= value.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return (n >>> 0).toString(36);
}
function activate({ host }) {
  return { async getPanel(panelId) {
    if (panelId !== "latest") throw Error("Unknown Anime News panel.");
    if (!host.fetch) throw Error("Anime News needs permission to connect to Anime News Network.");
    const response = await host.fetch({ url: FEED, headers: { Accept: "application/rss+xml, application/xml, text/xml" } });
    if (response.status !== 200) throw Error("Anime News Network returned HTTP " + response.status + ". Try again later.");
    const body = String(response.body ?? "");
    if (body.length > 1048576) throw Error("The news feed is too large.");
    if (!/<rss\b/i.test(body) || /<!ENTITY\b/i.test(body)) throw Error("Anime News Network returned an invalid RSS feed.");
    const items = [], seen = /* @__PURE__ */ new Set();
    let scanned = 0;
    for (const match of body.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)) {
      if (++scanned > 200 || items.length >= 30) break;
      const item = match[1], title = text(field(item, "title"), 300), raw = text(field(item, "link"), 2048);
      const url = raw.startsWith("/") && !raw.startsWith("//") ? ORIGIN + raw : raw;
      if (!title || !/^https:\/\/www\.animenewsnetwork\.com\/[^\s]*$/.test(url) || seen.has(url)) continue;
      seen.add(url);
      const time = Date.parse(text(field(item, "pubDate"), 100));
      items.push({ id: "news-" + hash(url), title, url, description: text(field(item, "description"), 1e3), ...Number.isFinite(time) ? { publishedAt: new Date(time).toISOString() } : {}, badge: "Anime News Network" });
    }
    if (scanned && !items.length) throw Error("The news feed contains no usable article links.");
    return { title: "Anime News", description: "Latest headlines from Anime News Network. Open an article to read it on the publisher\u2019s website.", items, actions: [], emptyMessage: "No news articles are available yet. Refresh to check again." };
  } };
}
export {
  activate
};
