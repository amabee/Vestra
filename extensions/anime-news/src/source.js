const ORIGIN = "https://www.animenewsnetwork.com";
const FEED = ORIGIN + "/news/rss.xml?ann-edition=us";
function decode(s) {
  return String(s).replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (_, key) => {
      const named = {
        amp: "&",
        lt: "<",
        gt: ">",
        quot: '"',
        apos: "'",
        nbsp: " ",
      };
      if (key[0] !== "#") return named[key.toLowerCase()] ?? _;
      const code =
        key[1]?.toLowerCase() === "x"
          ? parseInt(key.slice(2), 16)
          : parseInt(key.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : "�";
    },
  );
}
// RSS can wrap HTML in CDATA or encode it as XML text.
function xml(value) {
  return decode(value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1"));
}
function text(value, limit) {
  return decode(
    xml(value)
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*?)?\s*\/?>/gi, " "),
  )
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, limit);
}
function field(item, name) {
  return (
    new RegExp(
      "<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">",
      "i",
    ).exec(item)?.[1] ?? ""
  );
}
function hash(value) {
  let n = 2166136261;
  for (let i = 0; i < value.length; i++) {
    n ^= value.charCodeAt(i);
    n = Math.imul(n, 16777619);
  }
  return (n >>> 0).toString(36);
}
function previewImage(html) {
  const head = String(html)
    .slice(0, 131072)
    .split(/<\/head\s*>/i)[0]
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  for (const tag of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = {};
    for (const attr of tag[0].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g))
      attrs[attr[1].toLowerCase()] = decode(attr[3]);
    if (
      !["og:image", "og:image:secure_url", "twitter:image"].includes(
        (attrs.property ?? attrs.name)?.toLowerCase(),
      )
    )
      continue;
    const value =
      attrs.content?.startsWith("/") && !attrs.content.startsWith("//")
        ? ORIGIN + attrs.content
        : attrs.content;
    if (
      typeof value === "string" &&
      value.length <= 2048 &&
      /^https:\/\/www\.animenewsnetwork\.com\/(?:thumbnails|images|cms)\/[^\s"'<>]+$/i.test(
        value,
      )
    )
      return value;
  }
}
export function activate({ host }) {
  const stories = new Map(),
    previews = new Map();
  return {
    async getPreview(panelId, itemId) {
      if (panelId !== "latest" || !stories.has(itemId))
        throw Error("Unknown news preview.");
      const url = stories.get(itemId),
        cached = previews.get(url);
      if (cached && cached.expires > Date.now()) return cached.value;
      const response = await host.fetch({
        url,
        headers: { Accept: "text/html" },
      });
      if (response.status !== 200)
        throw Error(
          "Anime News preview returned HTTP " + response.status + ".",
        );
      const body = String(response.body ?? "");
      if (body.length > 2097152) throw Error("The news article is too large.");
      const imageUrl = previewImage(body);
      const value = imageUrl ? { imageUrl } : {};
      previews.delete(url);
      previews.set(url, {
        value,
        expires: Date.now() + (value.imageUrl ? 3600000 : 300000),
      });
      while (previews.size > 48) previews.delete(previews.keys().next().value);
      return value;
    },
    async getPanel(panelId) {
      if (panelId !== "latest") throw Error("Unknown Anime News panel.");
      if (!host.fetch)
        throw Error(
          "Anime News needs permission to connect to Anime News Network.",
        );
      const response = await host.fetch({
        url: FEED,
        headers: { Accept: "application/rss+xml, application/xml, text/xml" },
      });
      if (response.status !== 200)
        throw Error(
          "Anime News Network returned HTTP " +
            response.status +
            ". Try again later.",
        );
      const body = String(response.body ?? "");
      if (body.length > 1048576) throw Error("The news feed is too large.");
      if (!/<rss\b/i.test(body) || /<!ENTITY\b/i.test(body))
        throw Error("Anime News Network returned an invalid RSS feed.");
      const items = [],
        seen = new Set();
      let scanned = 0;
      for (const match of body.matchAll(
        /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi,
      )) {
        if (++scanned > 200 || items.length >= 30) break;
        const item = match[1],
          title = text(field(item, "title"), 300),
          raw = xml(field(item, "link")).trim();
        const url =
          raw.startsWith("/") && !raw.startsWith("//") ? ORIGIN + raw : raw;
        if (
          !title ||
          url.length > 2048 ||
          !/^https:\/\/www\.animenewsnetwork\.com\/[^\s]*$/.test(url) ||
          seen.has(url)
        )
          continue;
        seen.add(url);
        const time = Date.parse(text(field(item, "pubDate"), 100));
        items.push({
          id: "news-" + hash(url),
          title,
          url,
          description: text(field(item, "description"), 1000),
          ...(Number.isFinite(time)
            ? { publishedAt: new Date(time).toISOString() }
            : {}),
          badge: "Anime News Network",
        });
      }
      if (scanned && !items.length)
        throw Error("The news feed contains no usable article links.");
      stories.clear();
      for (const item of items) stories.set(item.id, item.url);
      return {
        layout: "news",
        title: "Anime News",
        description:
          "Latest headlines from Anime News Network. Open an article to read it on the publisher’s website.",
        items,
        actions: [],
        emptyMessage:
          "No news articles are available yet. Refresh to check again.",
      };
    },
  };
}
