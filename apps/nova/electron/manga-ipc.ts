import { getSettings } from "@vestra/storage";
import { handleIpc } from "./ipc-security";
import {
  aniListMangaEntries,
  aniListMangaIdentity,
  aniListMangaVisible,
  emitAniList,
} from "./anilist-sync-events";
import { z } from "zod";
import { getDriver, resolveDataDir } from "./services";
import { join } from "node:path";
import { MangaCoverCache } from "./manga-cover-cache";
import { MangaDiscovery } from "./manga-discovery";
import { MangaTitleResolver } from "./manga-title-resolver";
import { MangaDetails } from "./manga-details";
import type { MangaBookmarkRepository } from "./manga-bookmarks";
import { MangaService } from "./manga-service";
import { chapterDownloadRequest, downloadMangaChapter } from "./manga-download";
import { registerOfflineManga } from "./offline-manga";
import { offlineDownloads } from "./offline-downloads";
import { OFFLINE_MANGA_SOURCE } from "../shared/offline-downloads";
let service: MangaService | null = null;
export function getMangaService(): MangaService {
  return (service ??= new MangaService(
    getDriver(),
    new MangaCoverCache(join(resolveDataDir(), "manga-covers")),
  ));
}
const text = z.string().min(1).max(4096);
export function registerMangaIpc(
  image: (request: unknown) => Promise<unknown>,
  bookmarks: MangaBookmarkRepository,
): void {
  const api = getMangaService();
  api.registerCatalogueImages(image);
  api.registerBookmarks(bookmarks);
  registerOfflineManga(api, getDriver());
  const includeAdult = async () =>
    (await getSettings(getDriver())).privacy.showAdultContent;
  const details = new MangaDetails(
    getDriver(),
    (id, url) => api.catalogueCover(id, url),
    undefined,
    (id, url) => api.catalogueBanner(id, url),
    includeAdult,
  );
  const resolver = new MangaTitleResolver(getDriver(), api, (id) =>
    details.get(id),
  );
  handleIpc("manga:resolve", async (_e, p, selection) => {
    const provider = z.string().min(1).max(120).parse(p);
    const input = z
      .discriminatedUnion("kind", [
        z.object({
          kind: z.literal("catalogue"),
          id: z.number().int().positive(),
        }),
        z.object({
          kind: z.literal("source"),
          source: z.string().min(1).max(120),
          id: text,
          title: z.string().max(500).optional(),
        }),
      ])
      .parse(selection);
    const book = await (input.kind === "catalogue"
      ? resolver.catalogue(provider, input.id)
      : resolver.source(provider, input.source, input.id, input.title));
    if (input.kind === "catalogue" && book)
      await emitAniList((sync) => sync.bindManga(provider, book.id, input.id));
    return book;
  });
  handleIpc("manga:unread", async (_e, p, b, catalogue) => {
    const provider = z.string().min(1).max(120).parse(p);
    const book = text.parse(b);
    const isCatalogue = z.boolean().parse(catalogue);
    const resolved = isCatalogue
      ? await resolver.knownCatalogueBook(
          provider,
          z.coerce.number().int().positive().parse(book),
        )
      : book;
    return resolved ? api.unread(provider, resolved) : null;
  });
  handleIpc("manga:mark-chapters", (_e, p, b, read) =>
    api.markChapters(text.parse(p), text.parse(b), z.boolean().parse(read)),
  );
  const discovery = new MangaDiscovery(
    getDriver(),
    (id, url) => api.catalogueCover(id, url),
    undefined,
    undefined,
    includeAdult,
  );
  handleIpc("manga:discover", async (_e, filters) => {
    const page = await discovery.browse(filters);
    page.items.forEach((item) => api.registerCatalogueTitle(item));
    api.preloadArtwork(
      page.items
        .map((item) => item.cover)
        .filter((value): value is string => !!value),
    );
    return page;
  });
  handleIpc("manga:sources", async () => {
    const hasOffline = await offlineDownloads(getDriver())
      .hasManga()
      .catch(() => false);
    return api
      .list()
      .filter((source) => hasOffline || source.id !== OFFLINE_MANGA_SOURCE);
  });
  handleIpc("manga:bookmarks", async () => {
    const rows = (await api.bookmarks()).filter((row) =>
      aniListMangaVisible(row.source, row.book.id),
    );
    const ids = new Set(
      rows.map((row) => aniListMangaIdentity(row.source, row.book.id)),
    );
    for (const entry of aniListMangaEntries()) {
      if (ids.has(entry.mediaId)) continue;
      const title = {
        id: entry.mediaId,
        title:
          entry.media.title.english ||
          entry.media.title.romaji ||
          entry.media.title.native ||
          "Untitled",
        genres: [],
        origin: null,
        status: null,
        score: null,
      };
      api.registerCatalogueTitle(title);
      const url = entry.media.coverImage?.large;
      rows.push({
        kind: "catalogue",
        source: "anilist",
        book: {
          id: String(entry.mediaId),
          title: title.title,
          ...(url ? { cover: api.catalogueCover(entry.mediaId, url) } : {}),
        },
        savedAt: new Date(entry.updatedAt * 1000).toISOString(),
      });
    }
    return rows;
  });
  handleIpc("manga:bookmark", (_e, kind, source, id, saved) =>
    api.bookmark(
      z.enum(["source", "catalogue"]).parse(kind),
      z.string().min(1).max(120).parse(source),
      text.parse(id),
      z.boolean().parse(saved),
    ),
  );
  handleIpc("manga:book", (_e, p, id, title) =>
    api.resolveBook(
      text.parse(p),
      text.parse(id),
      z.string().trim().max(500).optional().parse(title),
    ),
  );
  handleIpc("manga:info", async (_e, p, id) => {
    if (p === OFFLINE_MANGA_SOURCE) return null;
    const book = api.knownBook(text.parse(p), text.parse(id));
    const info = await details.source(book.title);
    if (info) {
      api.registerCatalogueTitle(info);
      await emitAniList((sync) =>
        sync.bindManga(text.parse(p), book.id, info.id),
      );
    }
    return info;
  });
  handleIpc("manga:details", async (_e, id) => {
    const info = await details.get(z.number().int().positive().parse(id));
    if (info) api.registerCatalogueTitle(info);
    return info;
  });
  handleIpc("manga:catalogue-cover", (_e, id) =>
    api.refreshCatalogueCover(z.number().int().positive().parse(id)),
  );
  handleIpc("manga:recent", (_e, p) => api.recent(text.parse(p)));
  handleIpc("manga:search-page", (_e, p, q, page) =>
    api.searchPage(
      text.parse(p),
      z.string().trim().min(1).max(500).parse(q),
      z.number().int().min(1).max(1000).parse(page),
    ),
  );
  handleIpc("manga:search", (_e, p, q) =>
    api.search(text.parse(p), z.string().trim().min(1).max(500).parse(q)),
  );
  handleIpc("manga:chapters", (_e, p, b) =>
    api.chapters(text.parse(p), text.parse(b)),
  );
  handleIpc("manga:download-chapter", (_e, raw) =>
    downloadMangaChapter(api, chapterDownloadRequest.parse(raw)),
  );
  handleIpc("manga:pages", (_e, p, b, c) =>
    api.pages(text.parse(p), text.parse(b), text.parse(c)),
  );
  handleIpc("manga:image", (_e, h) => api.image(z.string().uuid().parse(h)));
  handleIpc("manga:cover", (_e, p, b, refresh) =>
    api.cover(text.parse(p), text.parse(b), z.boolean().parse(refresh)),
  );
  handleIpc("manga:progress", (_e, p, b) =>
    api.progress(text.parse(p), text.parse(b)),
  );
  handleIpc("manga:save", (_e, p, b, c, n) =>
    api.save(
      text.parse(p),
      text.parse(b),
      text.parse(c),
      z.number().int().nonnegative().parse(n),
    ),
  );
}
