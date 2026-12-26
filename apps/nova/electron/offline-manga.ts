import { posix } from "node:path";
import type { StorageDriver } from "@vestra/storage";
import { z } from "zod";
import { OFFLINE_MANGA_SOURCE } from "../shared/offline-downloads";
import type { MangaService, ReadingProgressRepository } from "./manga-service";
import { downloadId, offlineDownloads, torrentHash } from "./offline-downloads";
import { mangaArchiveEntries, readArchivePage } from "./offline-manga-archive";

const storageKey = "offline-manga-progress-v1";
const position = z.object({
  chapterId: downloadId,
  page: z.number().int().nonnegative().max(1999),
  updatedAt: z.string().datetime(),
});
const positions = z.record(
  torrentHash,
  z.object({ title: z.string(), progress: position }),
);
const order = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});
// MangaService hands the renderer UUID image handles. These internal identifiers
// resolve only through the local archive callback and are never fetched over HTTP.
const pageOrigin = "https://offline.invalid";

export function registerOfflineManga(
  service: MangaService,
  driver: StorageDriver,
) {
  const library = offlineDownloads(driver);
  const read = async () =>
    positions.parse((await driver.read(storageKey)) ?? {});
  let writes = Promise.resolve();
  const progress: ReadingProgressRepository = {
    async read(id) {
      return (await read())[id]?.progress ?? null;
    },
    async save(id, chapterId, page, _pageCount, title) {
      const work = writes.then(async () => {
        const rows = await read();
        rows[id] = {
          title,
          progress: { chapterId, page, updatedAt: new Date().toISOString() },
        };
        await driver.write(storageKey, positions.parse(rows));
      });
      writes = work.catch(() => undefined);
      await work;
    },
    async recent() {
      // Deleted books keep their place, but have nothing to continue.
      const saved = new Set((await library.list()).map((row) => row.hash));
      const entries = Object.entries(await read())
        .filter(([id]) => saved.has(id))
        .sort(([, a], [, b]) =>
          b.progress.updatedAt.localeCompare(a.progress.updatedAt),
        );
      return {
        entries: entries.slice(0, 12).map(([id, row]) => ({
          book: { id, title: row.title },
          progress: row.progress,
        })),
        truncated: entries.length > 12,
        unreadable: 0,
      };
    },
    async import(_id, value) {
      return position.parse(value);
    },
  };
  const archives = new Map<string, ReturnType<typeof mangaArchiveEntries>>();
  async function pages(file: { path: string; mtimeMs: number }) {
    const key = JSON.stringify([file.path, file.mtimeMs]);
    let index = archives.get(key);
    if (!index) {
      index = mangaArchiveEntries(file.path);
      archives.set(key, index);
      void index.catch(() => archives.delete(key));
      if (archives.size > 6) archives.delete(archives.keys().next().value!);
    }
    return index;
  }
  service.register(
    OFFLINE_MANGA_SOURCE,
    "Offline downloads",
    async (method, [arg]) => {
      if (method === "search") {
        const { query } = z.object({ query: z.string() }).parse(arg);
        return (await library.list())
          .filter(
            (row) =>
              row.files.some((file) => file.kind === "manga") &&
              row.title.toLowerCase().includes(query.toLowerCase()),
          )
          .map(({ hash, title }) => ({ id: hash, title }));
      }
      if (method === "findChapters") {
        const book = await library.download(torrentHash.parse(arg));
        if (!book) throw Error("This manga is no longer in Offline downloads.");
        return book.files
          .filter((file) => file.kind === "manga")
          .sort((a, b) =>
            a.chapter && b.chapter
              ? a.chapter.index - b.chapter.index ||
                order.compare(a.chapter.number, b.chapter.number)
              : order.compare(a.name, b.name),
          )
          .map((file, index) => ({
            id: file.id,
            title: posix.basename(file.name).replace(/\.(cbz|zip)$/i, ""),
            chapter: file.chapter?.number ?? String(index + 1),
            index,
          }));
      }
      if (method === "findChapterPages") {
        const file = await library.file(downloadId.parse(arg), "manga");
        return (await pages(file)).map((_, index) => ({
          url: `${pageOrigin}/${file.id}/${index}`,
          index,
        }));
      }
      throw Error("This operation is unavailable for offline manga.");
    },
    async (request) => {
      const { url } = z.object({ url: z.string().url() }).parse(request);
      const parsed = new URL(url);
      const match = /^\/(download-[a-f0-9]{64})\/(\d{1,4})$/.exec(
        parsed.pathname,
      );
      if (parsed.origin !== pageOrigin || !match)
        throw Error("Invalid offline page.");
      const file = await library.file(downloadId.parse(match[1]), "manga");
      const entry = (await pages(file))[Number(match[2])];
      if (!entry) throw Error("This page is no longer in the archive.");
      return readArchivePage(file.path, entry);
    },
    progress,
  );
}
