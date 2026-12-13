import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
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
