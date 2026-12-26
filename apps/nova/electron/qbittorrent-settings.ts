import {
  installedTorrentSources,
  searchTorrentExtension,
} from "./torrent-extensions";
import { handleIpc } from "./ipc-security";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { safeStorage } from "electron";
import { getServerEnv, setQbittorrentCredentials } from "@vestra/config";
import { qbittorrent } from "@vestra/api";
import { getSettings } from "@vestra/storage";
import { z } from "zod";
import { resolveDataDir, getDriver } from "./services";
import {
  archiveTorrentSearchId,
  searchArchiveTorrents,
} from "./archive-torrent-search";
import { downloadId, offlineDownloads, torrentHash } from "./offline-downloads";
import {
  fetchTrackerTorrent,
  isTrackerTorrent,
  lstSearchId,
  lstStatus,
  saveLstToken,
  searchLstTorrents,
  torrentClawStatus,
  saveTorrentClawKey,
} from "./tracker-torrents";
const credentials = z
  .object({
    url: z
      .string()
      .trim()
      .url()
      .max(2048)
      .refine((value) => {
        const u = new URL(value);
        return (
          ["http:", "https:"].includes(u.protocol) &&
          !u.username &&
          !u.password &&
          !u.search &&
          !u.hash
        );
      }),
    username: z.string().trim().min(1).max(128),
    password: z.string().max(4096),
  })
  .strict();
let saved = false,
  loadError = false,
  writing = false;
let environment: { url: string; username: string; password: string };
const file = () => join(resolveDataDir(), "qbittorrent-credentials.enc");
const encrypted = () =>
  safeStorage.isEncryptionAvailable() &&
  (process.platform !== "linux" ||
    safeStorage.getSelectedStorageBackend() !== "basic_text");
function apply(value: { url: string; username: string; password: string }) {
  setQbittorrentCredentials(value);
  qbittorrent.resetQbittorrentSession();
}
export async function loadQbittorrentSettings() {
  const env = getServerEnv();
  environment ??= {
    url: env.QBITTORRENT_URL ?? "",
    username: env.QBITTORRENT_USERNAME ?? "",
    password: env.QBITTORRENT_PASSWORD ?? "",
  };
  try {
    const bytes = await readFile(file());
    if (!encrypted()) throw Error("Encryption unavailable");
    apply(credentials.parse(JSON.parse(safeStorage.decryptString(bytes))));
    saved = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") loadError = true;
  }
}
export function qbittorrentSettingsStatus() {
  const env = getServerEnv();
  return {
    configured: Boolean(env.QBITTORRENT_URL && env.QBITTORRENT_USERNAME),
    saved,
    loadError,
    encryptionAvailable: encrypted(),
    url: env.QBITTORRENT_URL ?? "http://localhost:8080",
    username: env.QBITTORRENT_USERNAME ?? "",
    source: saved ? "settings" : env.QBITTORRENT_URL ? "environment" : "none",
  };
}
export async function saveQbittorrentSettings(raw: unknown) {
  if (writing)
    throw Error("A torrent connection update is already in progress.");
  const result = raw === null ? null : credentials.safeParse(raw);
  if (result && !result.success)
    throw Error(
      "Enter an http(s) Web UI URL, username and password. Put credentials in their own fields.",
    );
  writing = true;
  try {
    if (!result) {
      await rm(file(), { force: true });
      apply(environment);
      saved = false;
    } else {
      if (!encrypted())
        throw Error("Secure credential storage is unavailable.");
      const bytes = safeStorage.encryptString(JSON.stringify(result.data));
      await mkdir(resolveDataDir(), { recursive: true });
      const temporary = file() + "." + randomUUID() + ".tmp";
      try {
        await writeFile(temporary, bytes, { mode: 0o600 });
        await rename(temporary, file());
      } finally {
        await rm(temporary, { force: true });
      }
      apply(result.data);
      saved = true;
    }
    loadError = false;
    return qbittorrentSettingsStatus();
  } finally {
    writing = false;
  }
}
export function registerTorrentIpc() {
  handleIpc("torrents:lst-status", () => lstStatus());
  handleIpc("torrents:lst-save", (_event, token) => saveLstToken(token));
  handleIpc("torrents:torrentclaw-status", () => torrentClawStatus());
  handleIpc("torrents:torrentclaw-save", (_event, key) =>
    saveTorrentClawKey(key),
  );
  handleIpc("torrents:configuration", () => qbittorrentSettingsStatus());
  handleIpc("torrents:save", (_event, value) => saveQbittorrentSettings(value));
  handleIpc("torrents:test", () => qbittorrent.getQbittorrentStatus());
  const settings = async () => {
    const settings = await getSettings(getDriver());
    if (!settings.downloads.qbittorrentEnabled)
      throw Error("Enable the torrent connection in Settings first.");
    if (!settings.downloads.category.trim())
      throw Error("Set a download category in Settings first.");
    return settings.downloads;
  };
  handleIpc("torrents:list", async () => {
    const value = await settings();
    return (
      await qbittorrent.listTorrents({ category: value.category })
    ).filter((row) => row.category === value.category);
  });
  handleIpc("torrents:offline-list", () =>
    offlineDownloads(getDriver()).list(),
  );
  handleIpc("torrents:offline-video", (_event, raw) =>
    offlineDownloads(getDriver()).video(downloadId.parse(raw)),
  );
  handleIpc("torrents:offline-clear-missing", () =>
    offlineDownloads(getDriver()).clearMissing(),
  );
  handleIpc("torrents:offline-remove", async (_event, raw) => {
    const request = z
      .object({
        hash: torrentHash,
        files: z.array(downloadId).min(1).max(5000).optional(),
        keepFiles: z.boolean().optional(),
      })
      .parse(raw);
    const library = offlineDownloads(getDriver());
    if (request.keepFiles || !(await library.fromTorrent(request.hash)))
      return library.remove(request);
    // qBittorrent reports an error for files deleted behind its back, so a
    // transfer it still has is deleted there, as a whole.
    if (request.files)
      throw Error("Files from a torrent can only be deleted together.");
    const { category } = await settings().catch(() => {
      throw Error(
        "qBittorrent looks after these files. Turn on its connection in Settings to delete them.",
      );
    });
    const transfer = (await qbittorrent.listTorrents()).find(
      (row) => row.hash.toLowerCase() === request.hash,
    );
    if (!transfer) return library.remove(request);
    if (transfer.category !== category)
      throw Error(
        "This transfer is outside Vestra's download category. Delete it in qBittorrent.",
      );
    await qbittorrent.deleteTorrents([transfer.hash], true);
    return {
      ...(await library.remove({ ...request, keepFiles: true })),
      freedBytes: transfer.sizeBytes,
    };
  });
  handleIpc("torrents:verify-offline", async (_event, raw) => {
    const hash = torrentHash.parse(raw);
    const { category } = await settings();
    const rows = await qbittorrent.listTorrents({ category });
    const transfer = rows.find(
      (row) => row.hash.toLowerCase() === hash && row.category === category,
    );
    if (!transfer)
      throw Error("This transfer is outside Vestra's download category.");
    if (
      transfer.progress !== 1 ||
      transfer.state === "checking" ||
      transfer.state === "error"
    )
      throw Error("Wait for qBittorrent to finish and verify this transfer.");
    return offlineDownloads(getDriver()).index(
      transfer,
      await qbittorrent.getTorrentFiles(hash),
    );
  });
  handleIpc("torrents:search-plugins", async () => {
    await settings();
    return [
      { id: archiveTorrentSearchId, name: "Internet Archive · Classic films" },
      ...((await lstStatus()).configured
        ? [{ id: lstSearchId, name: "LST" }]
        : []),
      ...(await installedTorrentSources()).map(({ id, name }) => ({
        id: "extension:" + id,
        name,
      })),
      ...(await qbittorrent.listSearchPlugins().catch(() => [])).filter(
        ({ id }) => id !== archiveTorrentSearchId && id !== lstSearchId,
      ),
    ];
  });
  let searching = false;
  handleIpc("torrents:search", async (_event, raw) => {
    const { query, plugin } = z
      .object({
        query: z.string().trim().min(2).max(200),
        plugin: z.string().min(1).max(120),
      })
      .parse(raw);
    if (searching)
      throw Error("Wait for the current torrent search to finish.");
    searching = true;
    try {
      await settings();
      if (plugin === lstSearchId) return await searchLstTorrents(query);
      if (plugin.startsWith("extension:"))
        return await searchTorrentExtension(
          plugin.slice("extension:".length),
          query,
        );
      return plugin === archiveTorrentSearchId
        ? await searchArchiveTorrents(query)
        : await qbittorrent.searchTorrents(query, plugin);
    } finally {
      searching = false;
    }
  });
  handleIpc("torrents:add", async (_event, raw) => {
    const urls = z
      .array(z.string().trim().min(1).max(8192))
      .min(1)
      .max(20)
      .parse(raw);
    const value = await settings();
    const files = [];
    const links = [];
    for (const url of urls) {
      if (isTrackerTorrent(url)) files.push(await fetchTrackerTorrent(url));
      else links.push(url);
    }
    await qbittorrent.addTorrent(
      {
        urls: links,
        category: value.category,
        paused: false,
      },
      files,
    );
  });
  for (const action of ["pause", "resume"] as const)
    handleIpc(`torrents:${action}`, async (_event, raw) => {
      const hash = z
        .string()
        .regex(/^[a-fA-F0-9]{40,64}$/)
        .parse(raw);
      const value = await settings();
      const own = await qbittorrent.listTorrents({ category: value.category });
      if (
        !own.some((row) => row.hash === hash && row.category === value.category)
      )
        throw Error("This transfer is outside Vestra's download category.");
      await (
        action === "pause"
          ? qbittorrent.pauseTorrents
          : qbittorrent.resumeTorrents
      )([hash]);
    });
}
