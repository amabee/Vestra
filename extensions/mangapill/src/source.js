// Copyright (c) 2026 Vestra contributors. MIT.
import { reader, pageOptions, links, images, url, text, asset, chapters, pages, elements, hasClass, sourceId } from "../../../lib/manga-common.js";
const ORIGIN = "https://mangapill.com";
const HOSTS = ["mangapill.com", "cdn.readdetectiveconan.com"];
const BOOK = /^\/manga\/([1-9]\d*)\/[a-z0-9][a-z0-9.-]*$/;
const CHAPTER = /^\/chapters\/([1-9]\d*)-([1-9]\d*)\/[a-z0-9][a-z0-9.-]*$/;
export function activate({ host }) {
 const read = reader(host, ORIGIN);
 async function searchPage(query, options = {}) {
  const { page } = pageOptions(options);
  if (typeof query !== "string" || query.length > 500) throw Error("Invalid MangaPill search query.");
  const q = query.trim(); if (!q) return { items: [], hasMore: false };
  const html = await read("/search?q=" + encodeURIComponent(q) + "&page=" + page);
  const region = elements(html, "div", a => hasClass(a, "grid") && hasClass(a, "grid-cols-2") && hasClass(a, "justify-end"))[0];
  if (!region) throw Error("MangaPill search markup changed. Check for an extension update.");
  const found = new Map();
  for (const a of links(region.body)) {
   const parsed = url(a.href, ORIGIN); if (parsed?.host !== "mangapill.com" || !BOOK.test(parsed.path)) continue;
   const old = found.get(parsed.path), image = images(a.body)[0];
   const cover = image ? asset(image["data-src"] || image.src, ORIGIN, HOSTS, ORIGIN + "/") : old?.cover;
   const title = text(a.text || old?.title || image?.alt).slice(0,500); if (!title) continue;
   found.set(parsed.path, { id: parsed.path, title, url: parsed.value, ...(cover ? { cover } : {}) });
  }
  const hasMore = links(html).some(a => {
   const parsed = url(a.href, ORIGIN);
   if (parsed?.host !== "mangapill.com" || !parsed.path.startsWith("/search?") || a.text.toLowerCase() !== "next") return false;
   const next = /[?&]page=(\d+)(?:&|$)/.exec(parsed.path), term = /[?&]q=([^&]*)/.exec(parsed.path);
   try { return Number(next?.[1]) === page + 1 && decodeURIComponent((term?.[1] || "").replace(/\+/g," ")) === q; } catch { return false; }
  });
  return { items: [...found.values()], hasMore };
 }
 return {
  searchPage, async search(query, options = {}) { return (await searchPage(query, { ...options, page: 1 })).items; },
  async getChapters(value) {
   const book = sourceId(value, ORIGIN, BOOK), bookId = BOOK.exec(book)[1];
   const html = await read(book), region = elements(html, "div", a => a.id === "chapters")[0];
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
   const raw = images(html).filter(a => hasClass(a, "js-page")).map(a => a["data-src"] || a.src);
   for (const image of raw) {
    const parsed = url(image, ORIGIN), prefix = "/file/mangap/" + match[1] + "/" + match[2] + "/";
    if (parsed?.host !== "cdn.readdetectiveconan.com" || !parsed.path.startsWith(prefix)) throw Error("MangaPill returned an unrelated reader image.");
   }
   return pages(raw, ORIGIN, HOSTS, ORIGIN + chapter);
  },
 };
}
