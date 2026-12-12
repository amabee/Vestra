// lib/manga-common.js
function text(value) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (raw, key) => {
    if (key[0] !== "#") return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }[key.toLowerCase()];
    const number = key[1].toLowerCase() === "x" ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return number > 0 && number <= 1114111 ? String.fromCodePoint(number) : "";
  }).replace(/\s+/g, " ").trim();
}
function attrs(value) {
  const out = {};
  for (const m of String(value).matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) out[m[1].toLowerCase()] = text(m[2] ?? m[3] ?? m[4]);
  return out;
}
function links(html) {
  return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => ({ ...attrs(m[1]), body: m[2], text: text(m[2]), offset: m.index }));
}
function images(html) {
  return [...html.matchAll(/<img\b([^>]*)>/gi)].map((m) => attrs(m[1]));
}
function hasClass(attributes, name) {
  return String(attributes.class ?? "").split(/\s+/).includes(name);
}
function elements(html, tag, predicate = () => true) {
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) throw Error("Invalid HTML element selector.");
  const tokens = new RegExp(`<(/?)${tag}\\b([^>]*)>`, "gi"), stack = [], rows = [];
  let match;
  while (match = tokens.exec(html)) {
    if (!match[1]) {
      if (stack.length > 1e3) throw Error("Source HTML is too deeply nested.");
      const attributes = attrs(match[2]);
      stack.push({ attributes, start: tokens.lastIndex, offset: match.index, selected: predicate(attributes) });
    } else {
      const entry = stack.pop();
      if (entry?.selected) rows.push({ ...entry, body: html.slice(entry.start, match.index) });
    }
  }
  return rows.sort((a, b) => a.offset - b.offset);
}
function url(raw, origin) {
  let value = String(raw ?? "").replace(/&amp;/g, "&").trim();
  if (value.startsWith("//")) value = "https:" + value;
  else if (value.startsWith("/")) value = origin + value;
  if (value.length > 4096 || /[\s\\\u0000-\u001f\u007f]/.test(value)) return null;
  const match = /^https:\/\/([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*)(\/[^#]*)?$/i.exec(value);
  if (!match) return null;
  let decoded;
  try {
    decoded = decodeURIComponent((match[2] ?? "/").split("?")[0]);
  } catch {
    return null;
  }
  if (/(?:^|\/)\.{1,2}(?:\/|$)|[\\\u0000-\u001f]/.test(decoded)) return null;
  return { value, host: match[1].toLowerCase(), path: match[2] ?? "/" };
}
function sourceId(raw, origin, pattern) {
  const parsed = url(raw, origin);
  if (!parsed || parsed.value !== origin + parsed.path || !pattern.test(parsed.path)) throw Error("Invalid identity for this manga source.");
  return parsed.path;
}
function pageOptions(options = {}) {
  const page = options.page ?? 1, limit = options.limit ?? 24;
  if (!Number.isInteger(page) || page < 1 || page > 1e3 || !Number.isInteger(limit) || limit < 1 || limit > 400) throw Error("Invalid manga search pagination.");
  return { page, limit: Math.min(50, limit) };
}
function asset(raw, origin, allowed, referer) {
  const parsed = url(raw, origin);
  return parsed && allowed.includes(parsed.host) ? { url: parsed.value, headers: { Referer: referer } } : null;
}
function pages(raw, origin, allowed, referer) {
  if (!Array.isArray(raw) || !raw.length || raw.length > 2e3) throw Error("The source did not return a valid page list.");
  return raw.map((row, index) => {
    const entry = asset(row, origin, allowed, referer);
    if (!entry) throw Error("The source returned an unapproved image host. Check for an extension update.");
    return { ...entry, index };
  });
}
function chapters(rows, language) {
  const unique = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (!row.id || unique.has(row.id)) continue;
    const match = String(row.title).match(/(?:chapter|chapitre|cap[ií]tulo|глава|ch\.?)[\s.:-]*(\d+(?:[.-]\d+)?)/i) ?? String(row.id).match(/(?:chapter[-/]|\/c)(\d+(?:[.-]\d+)?)/i);
    const number = match ? match[1].replace("-", ".") : "Special";
    unique.set(row.id, { id: row.id, title: text(row.title).slice(0, 500), number, language });
  }
  if (unique.size > 1e4) throw Error("The source returned too many chapters.");
  return [...unique.values()].sort((a, b) => {
    const an = Number(a.number), bn = Number(b.number);
    return Number.isFinite(an) && Number.isFinite(bn) ? an - bn : Number.isFinite(an) ? -1 : Number.isFinite(bn) ? 1 : 0;
  }).map((row, index) => ({ ...row, index }));
}
function reader(host, origin) {
  return async (path, json = false) => {
    const response = await host.fetch({ url: origin + path, method: "GET", headers: { Accept: json ? "application/json" : "text/html", Referer: origin + "/" } });
    if (response.status !== 200) throw Error(`Source returned HTTP ${response.status}.`);
    if (typeof response.body !== "string" || response.body.length > 4 * 1024 * 1024) throw Error("Source metadata exceeds its size limit.");
    if (/cf-chl-|<title[^>]*>\s*(?:Just a moment|Attention Required)/i.test(response.body)) throw Error("The source requires browser verification.");
    if (!json) return response.body;
    try {
      return JSON.parse(response.body);
    } catch {
      throw Error("The source returned invalid JSON.");
    }
  };
}

// extensions/mangapill/src/source.js
var ORIGIN = "https://mangapill.com";
var HOSTS = ["mangapill.com", "cdn.readdetectiveconan.com"];
var BOOK = /^\/manga\/([1-9]\d*)\/[a-z0-9][a-z0-9.-]*$/;
var CHAPTER = /^\/chapters\/([1-9]\d*)-([1-9]\d*)\/[a-z0-9][a-z0-9.-]*$/;
function activate({ host }) {
  const read = reader(host, ORIGIN);
  async function searchPage(query, options = {}) {
    const { page } = pageOptions(options);
    if (typeof query !== "string" || query.length > 500) throw Error("Invalid MangaPill search query.");
    const q = query.trim();
    if (!q) return { items: [], hasMore: false };
    const html = await read("/search?q=" + encodeURIComponent(q) + "&page=" + page);
    const region = elements(html, "div", (a) => hasClass(a, "grid") && hasClass(a, "grid-cols-2") && hasClass(a, "justify-end"))[0];
    if (!region) throw Error("MangaPill search markup changed. Check for an extension update.");
    const found = /* @__PURE__ */ new Map();
    for (const a of links(region.body)) {
      const parsed = url(a.href, ORIGIN);
      if (parsed?.host !== "mangapill.com" || !BOOK.test(parsed.path)) continue;
      const old = found.get(parsed.path), image = images(a.body)[0];
      const cover = image ? asset(image["data-src"] || image.src, ORIGIN, HOSTS, ORIGIN + "/") : old?.cover;
      const title = text(a.text || old?.title || image?.alt).slice(0, 500);
      if (!title) continue;
      found.set(parsed.path, { id: parsed.path, title, url: parsed.value, ...cover ? { cover } : {} });
    }
    const hasMore = links(html).some((a) => {
      const parsed = url(a.href, ORIGIN);
      if (parsed?.host !== "mangapill.com" || !parsed.path.startsWith("/search?") || a.text.toLowerCase() !== "next") return false;
      const next = /[?&]page=(\d+)(?:&|$)/.exec(parsed.path), term = /[?&]q=([^&]*)/.exec(parsed.path);
      try {
        return Number(next?.[1]) === page + 1 && decodeURIComponent((term?.[1] || "").replace(/\+/g, " ")) === q;
      } catch {
        return false;
      }
    });
    return { items: [...found.values()], hasMore };
  }
  return {
    searchPage,
    async search(query, options = {}) {
      return (await searchPage(query, { ...options, page: 1 })).items;
    },
    async getChapters(value) {
      const book = sourceId(value, ORIGIN, BOOK), bookId = BOOK.exec(book)[1];
      const html = await read(book), region = elements(html, "div", (a) => a.id === "chapters")[0];
      if (!region) throw Error("MangaPill chapter list is unavailable.");
      const rows = [];
      for (const a of links(region.body)) {
        const parsed = url(a.href, ORIGIN), match = CHAPTER.exec(parsed?.path || "");
        if (parsed?.host !== "mangapill.com" || !match || match[1] !== bookId) continue;
        rows.push({ id: parsed.path, title: a.text || a.title });
      }
      if (!rows.length) throw Error("MangaPill has no readable chapters for this title.");
      return chapters(rows, "en");
    },
    async getPages(value) {
      const chapter = sourceId(value, ORIGIN, CHAPTER), match = CHAPTER.exec(chapter), html = await read(chapter);
      const raw = images(html).filter((a) => hasClass(a, "js-page")).map((a) => a["data-src"] || a.src);
      for (const image of raw) {
        const parsed = url(image, ORIGIN), prefix = "/file/mangap/" + match[1] + "/" + match[2] + "/";
        if (parsed?.host !== "cdn.readdetectiveconan.com" || !parsed.path.startsWith(prefix)) throw Error("MangaPill returned an unrelated reader image.");
      }
      return pages(raw, ORIGIN, HOSTS, ORIGIN + chapter);
    }
  };
}
export {
  activate
};
