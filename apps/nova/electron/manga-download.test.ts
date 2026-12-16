import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeDriver } from "@vestra/storage";
import { expect, it, vi } from "vitest";
import { OFFLINE_MANGA_SOURCE } from "../shared/offline-downloads";
import { MangaService } from "./manga-service";
import { downloadMangaChapter } from "./manga-download";
import { OfflineDownloads } from "./offline-downloads";
import { registerOfflineManga } from "./offline-manga";

const fixture = vi.hoisted(() => ({ root: "" }));
vi.mock("./services", () => ({
  getDriver: () => new NodeDriver(fixture.root),
  resolveDataDir: () => fixture.root,
}));

it("retries a failed chapter, groups downloads, and reopens pages using disk state alone", async () => {
  fixture.root = await mkdtemp(join(tmpdir(), "vestra-chapter-"));
  try {
    const driver = new NodeDriver(fixture.root);
    const online = new MangaService(driver);
    const png =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKSUAAAAASUVORK5CYII=";
    let fail = true;
    const fetchImage = vi.fn(async (request: unknown) => {
      if (fail && (request as { url: string }).url.endsWith("/2"))
        throw Error("Fixture network failure");
      return { mimeType: "image/png", data: png };
    });
    online.register(
      "fixture",
      "Fixture",
      async (method) => {
        if (method === "search")
          return [{ id: "comic", title: "Fixture Manga" }];
        if (method === "findChapters")
          return [
            { id: "two", title: "The second chapter", chapter: "2", index: 0 },
            { id: "ten", title: "The tenth chapter", chapter: "10", index: 1 },
          ];
        return [2, 1].map((index) => ({
          url: "https://fixture.test/" + index,
          index,
        }));
      },
      fetchImage,
      {
        read: async () => null,
        save: async () => {},
        recent: async () => ({ entries: [], unreadable: 0, truncated: false }),
        import: async (_id, progress) => progress,
      },
    );
    await online.resolveBook("fixture", "comic", "Fixture Manga");
    const download = (chapter: string) =>
      downloadMangaChapter(online, {
        provider: "fixture",
        book: "comic",
        title: "Fixture Manga",
        chapter,
      });
    await expect(download("two")).rejects.toThrow("Fixture network failure");
    expect(await readdir(join(fixture.root, "downloads"))).toEqual([]);
    expect(await new OfflineDownloads(driver).list()).toEqual([]);

    fail = false;
    await download("two");
    await download("ten");
    await download("ten");
    expect(fetchImage).toHaveBeenCalledTimes(6);

    const restartedDriver = new NodeDriver(fixture.root);
    const library = new OfflineDownloads(restartedDriver);
    const [book] = await library.list();
    expect(book?.title).toBe("Fixture Manga");
    expect(book?.files).toHaveLength(2);
    const offline = new MangaService(restartedDriver);
    registerOfflineManga(offline, restartedDriver);
    await offline.resolveBook(OFFLINE_MANGA_SOURCE, book!.hash, book!.title);
    const chapters = await offline.chapters(OFFLINE_MANGA_SOURCE, book!.hash);
    expect(chapters.map((row) => row.chapter)).toEqual(["2", "10"]);
    const pages = await offline.pages(
      OFFLINE_MANGA_SOURCE,
      book!.hash,
      chapters[1]!.id,
    );
    expect(pages).toHaveLength(2);
    expect(await offline.image(pages[1]!.handle)).toBe(
      "data:image/png;base64," + png,
    );
    await offline.save(OFFLINE_MANGA_SOURCE, book!.hash, chapters[1]!.id, 1);
    const reader = new MangaService(new NodeDriver(fixture.root));
    registerOfflineManga(reader, new NodeDriver(fixture.root));
    await reader.resolveBook(OFFLINE_MANGA_SOURCE, book!.hash);
    expect(
      await reader.progress(OFFLINE_MANGA_SOURCE, book!.hash),
    ).toMatchObject({
      chapterId: chapters[1]!.id,
      page: 1,
    });
    expect(fetchImage).toHaveBeenCalledTimes(6);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});
