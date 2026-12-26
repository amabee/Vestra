import {
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getProgress,
  MemoryDriver,
  saveProgress,
  type StorageDriver,
} from "@vestra/storage";
import { torrentFileSchema, torrentSchema } from "@vestra/types";
import { OFFLINE_MANGA_SOURCE } from "../shared/offline-downloads";
import { MangaService } from "./manga-service";
import { offlineDownloads, OfflineDownloads } from "./offline-downloads";
import { mangaArchiveEntries } from "./offline-manga-archive";
import { registerOfflineManga } from "./offline-manga";

// A deflated ZIP with two identical PNG pages named 10.png and 2.png.
const comic = Buffer.from(
  "UEsDBBQAAAAIAEkEjF07/39dRAAAAEQAAAAGAAAAMTAucG5n6wzwc+flkuJiYGDg9fRwCWJgYGAEYQ4WBgaGrTI8TAwMDNyeLo4hFbeS//yXZ2B6zfi1P+q1AgMDA4Onq5/LOqeEJgBQSwMEFAAAAAgASQSMXTv/f11EAAAARAAAAAUAAAAyLnBuZ+sM8HPn5ZLiYmBg4PX0cAliYGBgBGEOFgYGhq0yPEwMDAzcni6OIRW3kv/8l2dges34tT/qtQIDAwODp6ufyzqnhCYAUEsBAhQAFAAAAAgASQSMXTv/f11EAAAARAAAAAYAAAAAAAAAAAAAAIABAAAAADEwLnBuZ1BLAQIUABQAAAAIAEkEjF07/39dRAAAAEQAAAAFAAAAAAAAAAAAAACAAWgAAAAyLnBuZ1BLBQYAAAAAAgACAGcAAADPAAAAAAA=",
  "base64",
);
const directories: string[] = [];
const hash = "a".repeat(40);
const episode = "Fixture.S02E01.mp4";
const chapter = "Chapter 2.cbz";

async function fixture() {
  const folder = await realpath(
    await mkdtemp(join(tmpdir(), "vestra-offline-")),
  );
  directories.push(folder);
  await writeFile(join(folder, episode), "video fixture");
  await writeFile(join(folder, chapter), comic);
  return {
    folder,
    transfer: torrentSchema.parse({
      hash,
      name: "Offline fixture",
      state: "seeding",
      progress: 1,
      savePath: folder,
    }),
    files: [
      torrentFileSchema.parse({
        index: 0,
        name: episode,
        sizeBytes: 13,
        progress: 1,
      }),
      torrentFileSchema.parse({
        index: 1,
        name: chapter,
        sizeBytes: comic.byteLength,
        progress: 1,
      }),
    ],
  };
}

function mangaReader(driver: StorageDriver) {
  const reader = new MangaService(driver);
  registerOfflineManga(reader, driver);
  return reader;
}

afterEach(async () => {
  await Promise.all(
    directories
      .splice(0)
      .map((folder) => rm(folder, { recursive: true, force: true })),
  );
});

it("lists and plays a direct episode without a qBittorrent transfer", async () => {
  const { folder } = await fixture();
  const driver = new MemoryDriver();
  const library = offlineDownloads(driver);
  const direct = "b".repeat(64);
  await library.addVideo(direct, "Fixture", folder, join(folder, episode), 13);
  await library.addVideo(direct, "Fixture", folder, join(folder, episode), 13);
  const [download] = await new OfflineDownloads(driver).list();
  expect(download?.files).toHaveLength(1);
  expect(download?.files[0]?.available).toBe(true);
  expect((await library.video("download-" + direct)).source.fileId).toBe(
    "download-" + direct,
  );
});

describe("deleting saved downloads", () => {
  const book = "c".repeat(64);
  const chapterIds = ["d", "e"].map((digit) => "download-" + digit.repeat(64));

  async function savedBook() {
    const { folder } = await fixture();
    const driver = new MemoryDriver();
    const library = offlineDownloads(driver);
    for (const [index, id] of chapterIds.entries()) {
      const path = join(folder, `${index}.cbz`);
      await writeFile(path, comic);
      await library.addManga(book, "Book", folder, path, id, {
        name: `Chapter ${index + 1}`,
        number: String(index + 1),
        index,
      });
    }
    return { folder, driver, library };
  }

  it("deletes one chapter, then the rest, and leaves other files alone", async () => {
    const { folder, driver, library } = await savedBook();
    const reader = mangaReader(driver);
    await reader.resolveBook(OFFLINE_MANGA_SOURCE, book, "Book");
    await reader.chapters(OFFLINE_MANGA_SOURCE, book);
    await reader.pages(OFFLINE_MANGA_SOURCE, book, chapterIds[1]!);
    await reader.save(OFFLINE_MANGA_SOURCE, book, chapterIds[1]!, 0);
    expect((await reader.recent(OFFLINE_MANGA_SOURCE)).entries).toHaveLength(1);
    expect(await library.fromTorrent(book)).toBe(false);
    expect(
      await library.remove({ hash: book, files: [chapterIds[0]!] }),
    ).toEqual({ removed: 1, freedBytes: comic.byteLength, failed: [] });
    expect((await library.list())[0]?.files.map((file) => file.id)).toEqual([
      chapterIds[1],
    ]);
    await library.remove({ hash: book });
    expect(await library.list()).toEqual([]);
    expect((await readdir(folder)).sort()).toEqual([chapter, episode].sort());
    expect((await reader.recent(OFFLINE_MANGA_SOURCE)).entries).toEqual([]);
  });

  it("clears only what is gone, and a changed file can still be deleted", async () => {
    const { folder, library } = await savedBook();
    await rm(join(folder, "0.cbz"));
    await writeFile(join(folder, "1.cbz"), "short");
    const files = (await library.list())[0]!.files;
    expect(files.map((file) => [file.available, file.bytesOnDisk])).toEqual([
      [false, 5],
      [false, 0],
    ]);
    expect(await library.clearMissing()).toBe(1);
    expect(await library.clearMissing()).toBe(0);
    expect(await readdir(folder)).toContain("1.cbz");
    expect((await library.remove({ hash: book })).freedBytes).toBe(5);
    expect(await library.list()).toEqual([]);
  });

  it("forgets the place in a deleted video, and folders it leaves empty", async () => {
    const { folder, transfer } = await fixture();
    await mkdir(join(folder, "Show", "Season"), { recursive: true });
    await writeFile(join(folder, "Show", "Season", episode), "video fixture");
    const driver = new MemoryDriver();
    const library = offlineDownloads(driver);
    await library.index(transfer, [
      torrentFileSchema.parse({
        index: 0,
        name: `Show/Season/${episode}`,
        sizeBytes: 13,
        progress: 1,
      }),
    ]);
    expect(await library.fromTorrent(hash)).toBe(true);
    const { id } = (await library.list())[0]!.files[0]!;
    const { item } = await library.video(id);
    await saveProgress(driver, {
      ref: item,
      episodeId: id,
      positionSeconds: 50,
      durationSeconds: 100,
    });
    await library.remove({ hash });
    expect(await getProgress(driver, item, id)).toBeNull();
    expect((await readdir(folder)).sort()).toEqual([chapter, episode].sort());
  });

  it("can forget a download and keep its files", async () => {
    const { folder, transfer, files } = await fixture();
    const library = new OfflineDownloads(new MemoryDriver());
    await library.index(transfer, files);
    expect(await library.remove({ hash, keepFiles: true })).toMatchObject({
      removed: 2,
      freedBytes: 0,
    });
    expect(await library.list()).toEqual([]);
    expect(await readdir(folder)).toHaveLength(2);
  });

  it("never follows a link out of the download folder", async () => {
    const { folder, library } = await savedBook();
    const outside = await fixture();
    await rm(join(folder, "0.cbz"));
    await mkdir(join(outside.folder, "real"));
    await symlink(
      join(outside.folder, "real"),
      join(folder, "0.cbz"),
      "junction",
    );
    const result = await library.remove({ hash: book });
    expect(result.removed).toBe(1);
    expect(result.failed.map((file) => file.name)).toEqual(["Chapter 1"]);
    expect(await readdir(outside.folder)).toContain("real");
    expect((await library.list())[0]?.files).toHaveLength(1);
  });
});

describe("offline torrent files", () => {
  it("persists completed local files, resumes a specific episode, and reports missing or partial files", async () => {
    const { folder, transfer, files } = await fixture();
    const driver = new MemoryDriver();
    const library = offlineDownloads(driver);
    await expect(library.index(transfer, files)).resolves.toEqual({
      available: 2,
      unavailable: 0,
    });
    const reopened = new OfflineDownloads(driver);
    const video = (await reopened.list())[0]!.files.find(
      (file) => file.kind === "video",
    )!;
    const { item, source } = await reopened.video(video.id);
    expect(source).toMatchObject({ fileId: video.id, season: 2, episode: 1 });
    await saveProgress(driver, {
      ref: item,
      episodeId: video.id,
      positionSeconds: 54.75,
      durationSeconds: 100,
    });
    expect((await reopened.video(video.id)).startAt).toBe(54.75);
    await writeFile(join(folder, episode), "short");
    expect((await reopened.list())[0]?.files[0]?.available).toBe(false);
    await expect(reopened.video(video.id)).rejects.toThrow(
      "missing, incomplete",
    );
  });

  it("uses natural page order and resumes the same manga archive and page after reopening", async () => {
    const { folder, transfer, files } = await fixture();
    const driver = new MemoryDriver();
    await offlineDownloads(driver).index(transfer, files);
    expect(
      (await mangaArchiveEntries(join(folder, chapter))).map(
        (entry) => entry.fileName,
      ),
    ).toEqual(["2.png", "10.png"]);
    const reader = mangaReader(driver);
    await reader.resolveBook(OFFLINE_MANGA_SOURCE, hash, transfer.name);
    const [first] = await reader.chapters(OFFLINE_MANGA_SOURCE, hash);
    const pages = await reader.pages(OFFLINE_MANGA_SOURCE, hash, first!.id);
    expect(pages).toHaveLength(2);
    await expect(reader.image(pages[1]!.handle)).resolves.toMatch(
      /^data:image\/png;base64,/,
    );
    await reader.save(OFFLINE_MANGA_SOURCE, hash, first!.id, 1);
    const reopened = mangaReader(driver);
    await reopened.resolveBook(OFFLINE_MANGA_SOURCE, hash);
    expect(await reopened.progress(OFFLINE_MANGA_SOURCE, hash)).toMatchObject({
      chapterId: first!.id,
      page: 1,
    });
  });

  it("refuses incomplete transfers, paths outside the download root, and invalid archives", async () => {
    const { folder, transfer, files } = await fixture();
    const library = new OfflineDownloads(new MemoryDriver());
    await expect(
      library.index({ ...transfer, progress: 0.9 }, files),
    ).rejects.toThrow("finish");
    await writeFile(join(folder, chapter), Buffer.alloc(comic.byteLength));
    await expect(
      library.index(transfer, [
        { ...files[0]!, name: "../" + episode },
        files[1]!,
      ]),
    ).rejects.toThrow("could not be verified");
    expect(await library.list()).toEqual([]);
  });
});
