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

// lib/anime-common.js
function sourcePath(value, origin, pattern) {
  const p = url(value, origin);
  if (!p || p.value !== origin + p.path || p.path.length > 500 || !pattern.test(p.path)) throw Error("Invalid anime source path.");
  return p.path;
}
function mediaUrl(value, origin) {
  const p = url(value, origin);
  if (!p || p.value.length > 2048 || !p.host.includes(".") || /^[\d.]+$/.test(p.host) || /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(p.host)) throw Error("Invalid public HTTPS media URL.");
  return p.value;
}
function request(host, origin) {
  return async (path, { json = false, full = false, method = "GET", headers = {}, body } = {}) => {
    const p = url(path, origin);
    if (!p) throw Error("Invalid source request.");
    const response = await host.fetch({ url: p.value, method, headers: { Accept: json ? "application/json" : "text/html", Referer: origin + "/", ...headers }, ...body === void 0 ? {} : { body } });
    if (response.status !== 200) throw Error(`Source returned HTTP ${response.status}.`);
    if (typeof response.body !== "string" || response.body.length > 2 * 1024 * 1024) throw Error("Source metadata exceeds its size limit.");
    if (/cf-chl-|<title[^>]*>\s*(?:Just a moment|Attention Required)/i.test(response.body)) throw Error("Source requires browser verification.");
    if (full) return response;
    if (!json) return response.body;
    try {
      return JSON.parse(response.body);
    } catch {
      throw Error("Source returned invalid JSON.");
    }
  };
}
function titles(rows, limit = 50) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) throw Error("Invalid anime search limit.");
  const found = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (!row.id || !text(row.title)) continue;
    found.set(row.id, { ...row, title: text(row.title).slice(0, 500), kind: "anime" });
  }
  return [...found.values()].slice(0, limit);
}
function episodes(rows, animeId) {
  const found = /* @__PURE__ */ new Map();
  for (const row of rows) {
    if (!row.id || !Number.isFinite(row.number) || row.number < 0 || row.number > 1e4) throw Error("Invalid source episode metadata.");
    found.set(row.id, { ...row, animeId, title: text(row.title ?? `Episode ${row.number}`).slice(0, 500) });
  }
  if (found.size > 5e3) throw Error("Source returned too many episodes.");
  return [...found.values()].sort((a, b) => a.number - b.number);
}
function rendition(raw, origin, { quality = "auto", type, headers, subtitles } = {}) {
  const value = mediaUrl(raw, origin), container = type ?? (/\.m3u8(?:[?#]|$)/i.test(value) ? "hls" : /\.mp4(?:[?#]|$)/i.test(value) ? "mp4" : /\.mkv(?:[?#]|$)/i.test(value) ? "mkv" : null);
  if (!container || !["hls", "mp4", "mkv"].includes(container)) throw Error("Source returned an embed page instead of playable media.");
  return { url: value, type: container, quality: String(quality).slice(0, 60) || "auto", ...headers ? { headers } : {}, ...subtitles?.length ? { subtitles } : {} };
}
function result(server, videoSources, headers) {
  if (!videoSources.length || videoSources.length > 50) throw Error("Source did not return playable media.");
  return { server, videoSources, ...headers ? { headers } : {} };
}

// extensions/animeworld/src/source.js
var ORIGIN = "https://www.animeworld.ac";
var BOOK = /^\/play\/[a-z0-9-]+\.[A-Za-z0-9_-]+$/;
var EPISODE = /^\/play\/[a-z0-9-]+\.[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/;
var SERVER = "AnimeWorld";
function activate({ host }) {
  const read = request(host, ORIGIN);
  return {
    async search(query, options = {}) {
      const term = String(query).trim().slice(0, 500);
      if (!term) return [];
      const html = await read("/filter?sort=0&keyword=" + encodeURIComponent(term));
      const rows = [];
      for (const container of elements(html, "div", (a) => hasClass(a, "film-list"))) {
        for (const link of links(container.body)) {
          if (!hasClass(link, "name")) continue;
          let id;
          try {
            id = sourcePath(link.href, ORIGIN, BOOK);
          } catch {
            continue;
          }
          rows.push({ id, title: link.text, url: ORIGIN + id });
        }
      }
      if (!rows.length && !/non ci sono anime con i filtri inseriti/i.test(html))
        throw Error("AnimeWorld search results were unavailable.");
      return titles(rows, options.limit);
    },
    async getEpisodes(value) {
      const book = sourcePath(value, ORIGIN, BOOK);
      const html = await read(book);
      const rows = [];
      for (const container of elements(html, "div", (a) => hasClass(a, "server") && !!a["data-name"])) {
        for (const link of links(container.body)) {
          const label = link["data-episode-num"];
          if (!/^\d+(?:\.\d+)?$/.test(label ?? "")) continue;
          let id;
          try {
            id = sourcePath(link.href, ORIGIN, EPISODE);
          } catch {
            continue;
          }
          if (!id.startsWith(book + "/") || !id.endsWith("/" + link["data-id"])) continue;
          rows.push({ id, number: Number(label), title: "Episode " + label, url: ORIGIN + id });
        }
      }
      if (!rows.length) throw Error("AnimeWorld episode inventory was unavailable.");
      return episodes(rows, book);
    },
    async getStreams(value, options = {}) {
      if (options.excludeServers?.includes(SERVER)) return [];
      const path = sourcePath(value, ORIGIN, EPISODE);
      const token = path.split("/").at(-1);
      const response = await read("/api/episode/info?id=" + encodeURIComponent(token), { json: true });
      if (response?.name !== token || typeof response.grabber !== "string")
        throw Error("AnimeWorld did not return a direct stream for this episode.");
      const media = rendition(response.grabber, ORIGIN);
      if (!/^https:\/\/(?:[a-z0-9-]+\.)?sweetpixel\.org\//i.test(media.url))
        throw Error("AnimeWorld returned an unreviewed media host.");
      return [result(SERVER, [media], { Referer: ORIGIN + path })];
    }
  };
}
export {
  activate
};
