import { createHash } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, relative, resolve, sep } from "node:path";
import { isVideoFile, parseMediaFilename } from "@vestra/core/filename";
import { getProgress, getSettings, type StorageDriver } from "@vestra/storage";
import type { MediaItem, Torrent, TorrentFile } from "@vestra/types";
import { z } from "zod";
import type {
  OfflineDownload,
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

async function checkFile(root: string, file: SavedFile) {
  try {
    const path = await realpath(file.path);
    if (!isWithin(root, path)) return null;
    const stats = await stat(path);
    return stats.isFile() && stats.size === file.sizeBytes
      ? { path, mtimeMs: stats.mtimeMs }
      : null;
  } catch {
    return null;
  }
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
    for (const { hash, title, root, files } of await this.read()) {
      const checked: OfflineDownload["files"] = [];
      for (let i = 0; i < files.length; i += 16) {
        checked.push(
          ...(await Promise.all(
            files.slice(i, i + 16).map(async (file) => ({
              id: file.id,
              name: file.name,
              kind: file.kind,
              sizeBytes: file.sizeBytes,
              available: !!(await checkFile(root, file)),
            })),
          )),
        );
      }
      downloads.push({ hash, title, files: checked });
    }
    return downloads;
  }

  async download(hash: string) {
    await this.writes;
    return (await this.read()).find((row) => row.hash === hash);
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
