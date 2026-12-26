import { createHash } from "node:crypto";
import { realpath, rmdir, stat, unlink } from "node:fs/promises";
import {
  basename,
  dirname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import { isVideoFile, parseMediaFilename } from "@vestra/core/filename";
import {
  clearProgress,
  getProgress,
  getSettings,
  type StorageDriver,
} from "@vestra/storage";
import type { MediaItem, Torrent, TorrentFile } from "@vestra/types";
import { z } from "zod";
import type {
  OfflineDownload,
  OfflineRemoval,
  OfflineRemoved,
  OfflineVideo,
} from "../shared/offline-downloads";
import { mangaArchiveEntries } from "./offline-manga-archive";

export const torrentHash = z
  .string()
  .regex(/^[a-f0-9]{40,64}$/i)
  .transform((value) => value.toLowerCase());
export const downloadId = z.string().regex(/^download-[a-f0-9]{64}$/);
const fileSchema = z.object({
  id: downloadId,
  name: z.string(),
  path: z.string(),
  kind: z.enum(["video", "manga"]),
  sizeBytes: z.number().int().positive(),
  chapter: z
    .object({
      number: z.string(),
      index: z.number().finite(),
    })
    .optional(),
});
const downloadSchema = z.object({
  hash: torrentHash,
  title: z.string(),
  root: z.string(),
  files: z.array(fileSchema),
});
const indexSchema = z.array(downloadSchema);
const storageKey = "offline-downloads-v1";
type SavedFile = z.infer<typeof fileSchema>;
type SavedDownload = z.infer<typeof downloadSchema>;

function isWithin(root: string, path: string) {
  const tail = relative(root, path);
  return (
    !!tail && tail !== ".." && !tail.startsWith(".." + sep) && !isAbsolute(tail)
  );
}

/** The file as it is on disk, whether or not it is still intact. */
async function findFile(root: string, file: SavedFile) {
  const path = await realpath(file.path);
  const stats = await stat(path);
  return isWithin(root, path) && stats.isFile()
    ? { path, mtimeMs: stats.mtimeMs, size: stats.size }
    : null;
}

async function checkFile(root: string, file: SavedFile) {
  const found = await findFile(root, file).catch(() => null);
  return found?.size === file.sizeBytes ? found : null;
}

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException)?.code;

/** Files Vestra fetched itself are named by their own entry, or as a chapter. */
const isTorrent = ({ hash, files }: SavedDownload) =>
  files.some((file) => file.id !== "download-" + hash && !file.chapter);

/** Deletes one saved file and says how much came back. */
async function deleteFile(root: string, file: SavedFile) {
  let found;
  try {
    found = await findFile(root, file);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return 0;
    throw error;
  }
  if (!found) throw Error("It is no longer inside its download folder.");
  try {
    await unlink(found.path);
  } catch (error) {
    if (errorCode(error) === "ENOENT") return 0;
    throw ["EBUSY", "EPERM", "EACCES"].includes(errorCode(error) ?? "")
      ? Error("It is open in another program, or Windows is protecting it.")
      : error;
  }
  // Take the folders it leaves empty. A folder with anything in it stays.
  for (
    let folder = dirname(found.path);
    isWithin(root, folder);
    folder = dirname(folder)
  )
    if (
      !(await rmdir(folder).then(
        () => true,
        () => false,
      ))
    )
      break;
  return found.size;
}

export class OfflineDownloads {
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private readonly driver: StorageDriver) {}

  private async read() {
    return indexSchema.parse((await this.driver.read(storageKey)) ?? []);
  }

  async list(): Promise<OfflineDownload[]> {
    await this.writes;
    const downloads: OfflineDownload[] = [];
    for (const entry of await this.read()) {
      const { hash, title, root, files } = entry;
      const checked: OfflineDownload["files"] = [];
      for (let i = 0; i < files.length; i += 16) {
        checked.push(
          ...(await Promise.all(
            files.slice(i, i + 16).map(async (file) => {
              const found = await findFile(root, file).catch(() => null);
              return {
                id: file.id,
                name: file.name,
                kind: file.kind,
                sizeBytes: file.sizeBytes,
                available: found?.size === file.sizeBytes,
                bytesOnDisk: found?.size ?? 0,
              };
            }),
          )),
        );
      }
      downloads.push({
        hash,
        title,
        torrent: isTorrent(entry),
        files: checked,
      });
    }
    return downloads;
  }

  async download(hash: string) {
    await this.writes;
    return (await this.read()).find((row) => row.hash === hash);
  }

  /** Whether qBittorrent, rather than Vestra, put these files on the disk. */
  async fromTorrent(hash: string) {
    const entry = await this.download(hash);
    if (!entry) throw Error("This is no longer in your saved downloads.");
    return isTorrent(entry);
  }

  /**
   * Take files off the list, deleting them unless asked to keep them.
   *
   * A file that cannot be deleted stays listed, so nothing is left on the disk
   * that the page no longer mentions.
   */
  async remove({
    hash,
    files: ids,
    keepFiles = false,
  }: OfflineRemoval): Promise<OfflineRemoved> {
    const result: OfflineRemoved = { removed: 0, freedBytes: 0, failed: [] };
    await this.drop(async (entry, file) => {
      if (entry.hash !== hash || (ids && !ids.includes(file.id))) return false;
      if (!keepFiles)
        try {
          result.freedBytes += await deleteFile(entry.root, file);
        } catch (error) {
          result.failed.push({
            name: file.name,
            reason: error instanceof Error ? error.message : String(error),
          });
          return false;
        }
      result.removed++;
      return true;
    });
    return result;
  }

  /** Forget entries whose file is gone. Never deletes anything. */
  async clearMissing() {
    let removed = 0;
    await this.drop(async (_entry, file) => {
      const gone = await stat(file.path).then(
        () => false,
        (error) => ["ENOENT", "ENOTDIR"].includes(errorCode(error) ?? ""),
      );
      if (gone) removed++;
      return gone;
    });
    return removed;
  }

  private async drop(
    test: (entry: SavedDownload, file: SavedFile) => Promise<boolean>,
  ) {
    const work = this.writes.then(async () => {
      const dropped: SavedFile[] = [];
      const kept: SavedDownload[] = [];
      for (const entry of await this.read()) {
        const files: SavedFile[] = [];
        for (const file of entry.files)
          (await test(entry, file)) ? dropped.push(file) : files.push(file);
        if (files.length) kept.push({ ...entry, files });
      }
      if (!dropped.length) return;
      await this.driver.write(storageKey, indexSchema.parse(kept));
      // Otherwise Continue watching would still offer a video that is gone.
      for (const file of dropped)
        if (file.kind === "video")
          await clearProgress(
            this.driver,
            { source: "local", sourceId: file.id, kind: "local-video" },
            file.id,
          ).catch(() => undefined);
    });
    this.writes = work.catch(() => undefined);
    await work;
  }

  async hasManga() {
    await this.writes;
    return (await this.read()).some(({ files }) =>
      files.some(({ kind }) => kind === "manga"),
    );
  }

  async file(id: string, kind: SavedFile["kind"]) {
    await this.writes;
    for (const { root, files } of await this.read()) {
      const file = files.find(
        (entry) => entry.id === id && entry.kind === kind,
      );
      if (!file) continue;
      const checked = await checkFile(root, file);
      if (!checked)
        throw new Error(
          "The downloaded file is missing, incomplete, or no longer on this drive.",
        );
      return { ...file, ...checked };
    }
    throw new Error("This file is not in Offline downloads.");
  }

  async index(torrent: Torrent, rows: TorrentFile[]) {
    if (
      torrent.progress !== 1 ||
      torrent.state === "checking" ||
      torrent.state === "error"
    )
      throw new Error(
        "Wait for qBittorrent to finish and verify this transfer.",
      );
    const hash = torrentHash.parse(torrent.hash);
    if (!isAbsolute(torrent.savePath) || /^[/\\]{2}/.test(torrent.savePath))
      throw new Error(
        "This transfer has no local download path. Use qBittorrent on this computer or a locally mounted drive.",
      );
    const root = await realpath(torrent.savePath).catch(() => null);
    if (!root)
      throw new Error(
        "The qBittorrent download folder is not available on this computer.",
      );
    const extensions = (
      await getSettings(this.driver)
    ).library.videoExtensions.map((extension) => extension.toLowerCase());
    const files: SavedFile[] = [];
    const seen = new Set<string>();
    let unavailable = 0;
    for (const row of rows) {
      const name = row.name.replaceAll("\\", "/");
      const kind = /\.(cbz|zip)$/i.test(name)
        ? "manga"
        : isVideoFile(name, extensions)
          ? "video"
          : null;
      if (!kind || row.priority === 0) continue;
      const id =
        "download-" +
        createHash("sha256").update(`${hash}:${row.index}`).digest("hex");
      if (
        seen.has(id) ||
        row.progress !== 1 ||
        !Number.isSafeInteger(row.sizeBytes) ||
        row.sizeBytes <= 0 ||
        name
          .split("/")
          .some(
            (part) =>
              !part || part === "." || part === ".." || /[:\0]/.test(part),
          )
      ) {
        unavailable++;
        continue;
      }
      const file = {
        id,
        name,
        kind,
        path: resolve(root, name),
        sizeBytes: row.sizeBytes,
      } satisfies SavedFile;
      const checked = await checkFile(root, file);
      if (
        !checked ||
        (kind === "manga" &&
          !(await mangaArchiveEntries(checked.path).catch(() => null)))
      ) {
        unavailable++;
        continue;
      }
      seen.add(id);
      files.push(file);
    }
    if (!files.length)
      throw new Error(
        unavailable
          ? "The completed files could not be verified on this computer. Check the download location and file formats."
          : "This transfer has no supported video or CBZ/ZIP manga files.",
      );

    await this.save({ hash, title: torrent.name || hash, root, files });
    return { available: files.length, unavailable };
  }

  async addVideo(
    hash: string,
    title: string,
    root: string,
    path: string,
    sizeBytes: number,
  ) {
    const file: SavedFile = {
      id: "download-" + hash,
      name: basename(path),
      path,
      sizeBytes,
      kind: "video",
    };
    if (!(await checkFile(root, file)))
      throw Error("The downloaded video could not be verified.");
    await this.save({ hash, title, root, files: [file] });
  }

  async addManga(
    hash: string,
    title: string,
    root: string,
    path: string,
    id: string,
    chapter: { name: string; number: string; index: number },
  ) {
    const file: SavedFile = {
      id,
      name: chapter.name,
      path,
      kind: "manga",
      sizeBytes: (await stat(path)).size,
      chapter: { number: chapter.number, index: chapter.index },
    };
    if (!(await checkFile(root, file)))
      throw Error("The downloaded chapter could not be verified.");
    await this.save({ hash, title, root, files: [file] }, true);
  }

  private async save(entry: SavedDownload, append = false) {
    const work = this.writes.then(async () => {
      const previous = await this.read();
      const existing = append
        ? previous.find(
            (row) => row.hash === entry.hash && row.root === entry.root,
          )
        : undefined;
      const ids = new Set(entry.files.map((file) => file.id));
      const files = [
        ...entry.files,
        ...(existing?.files.filter((file) => !ids.has(file.id)) ?? []),
      ];
      await this.driver.write(
        storageKey,
        indexSchema.parse([
          { ...entry, files },
          ...previous.filter((row) => row.hash !== entry.hash),
        ]),
      );
    });
    this.writes = work.catch(() => undefined);
    await work;
  }

  async video(id: string): Promise<OfflineVideo> {
    const file = await this.file(id, "video");
    const fileName = basename(file.name);
    const parsed = parseMediaFilename(fileName);
    const item: MediaItem = {
      source: "local",
      sourceId: id,
      kind: "local-video",
      title: parsed.title || fileName,
      originalTitle: fileName,
      year: parsed.year,
      overview: null,
      images: {
        poster: null,
        backdrop: null,
        thumbnail: null,
        placeholder: null,
      },
      rating: { score: null, votes: null },
      genres: [],
      status: "released",
      durationSeconds: null,
      isSeries: parsed.episode !== null,
      sourceUrl: null,
    };
    const settings = await getSettings(this.driver);
    const saved = settings.playback.rememberPosition
      ? await getProgress(this.driver, item, id)
      : null;
    return {
      item,
      source: {
        kind: "file",
        fileId: id,
        fileName,
        locator: `vestra-media://local/${id}`,
        mimeType: null,
        label: fileName,
        priority: 0,
        season: parsed.season,
        episode: parsed.episode,
      },
      startAt: saved && !saved.completed ? saved.positionSeconds : 0,
    };
  }
}

const libraries = new WeakMap<StorageDriver, OfflineDownloads>();
export function offlineDownloads(driver: StorageDriver) {
  let library = libraries.get(driver);
  if (!library) {
    library = new OfflineDownloads(driver);
    libraries.set(driver, library);
  }
  return library;
}
