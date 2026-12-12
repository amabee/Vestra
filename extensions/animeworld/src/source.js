import { request, sourcePath, titles, episodes, links, elements, hasClass, rendition, result } from "../../../lib/anime-common.js";

const ORIGIN = "https://www.animeworld.ac";
const BOOK = /^\/play\/[a-z0-9-]+\.[A-Za-z0-9_-]+$/;
const EPISODE = /^\/play\/[a-z0-9-]+\.[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/;
const SERVER = "AnimeWorld";

export function activate({host}) {
  const read = request(host, ORIGIN);
  return {
    async search(query, options = {}) {
      const term = String(query).trim().slice(0, 500);
      if (!term) return [];
      const html = await read("/filter?sort=0&keyword=" + encodeURIComponent(term));
      const rows = [];
      for (const container of elements(html, "div", a => hasClass(a, "film-list"))) {
        for (const link of links(container.body)) {
          if (!hasClass(link, "name")) continue;
          let id;
          try { id = sourcePath(link.href, ORIGIN, BOOK); } catch { continue; }
          rows.push({id, title: link.text, url: ORIGIN + id});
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
      for (const container of elements(html, "div", a => hasClass(a, "server") && !!a["data-name"])) {
        for (const link of links(container.body)) {
          const label = link["data-episode-num"];
          if (!/^\d+(?:\.\d+)?$/.test(label ?? "")) continue;
          let id;
          try { id = sourcePath(link.href, ORIGIN, EPISODE); } catch { continue; }
          if (!id.startsWith(book + "/") || !id.endsWith("/" + link["data-id"])) continue;
          rows.push({id, number: Number(label), title: "Episode " + label, url: ORIGIN + id});
        }
      }
      if (!rows.length) throw Error("AnimeWorld episode inventory was unavailable.");
      return episodes(rows, book);
    },

    async getStreams(value, options = {}) {
      if (options.excludeServers?.includes(SERVER)) return [];
      const path = sourcePath(value, ORIGIN, EPISODE);
      const token = path.split("/").at(-1);
      const response = await read("/api/episode/info?id=" + encodeURIComponent(token), {json: true});
      if (response?.name !== token || typeof response.grabber !== "string")
        throw Error("AnimeWorld did not return a direct stream for this episode.");
      const media = rendition(response.grabber, ORIGIN);
      if (!/^https:\/\/(?:[a-z0-9-]+\.)?sweetpixel\.org\//i.test(media.url))
        throw Error("AnimeWorld returned an unreviewed media host.");
      return [result(SERVER, [media], {Referer: ORIGIN + path})];
    },
  };
}
