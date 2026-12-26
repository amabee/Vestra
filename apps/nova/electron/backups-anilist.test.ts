import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  NodeDriver,
  addToWatchlist,
  removeFromWatchlist,
} from "@vestra/storage";
import type { MediaItem } from "@vestra/types";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { AniListChange } from "../shared/anilist-sync";
import type { AniListAccount } from "./anilist-account";
import { AniListLibrarySync } from "./anilist-library-sync";
import { AnimePlaylists } from "./anime-playlists";
import { Backups } from "./backups";

/** Restoring must not add old titles to someone's AniList account. */

let root: string;
let data: string;
beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "vestra-backups-anilist-"));
  data = join(root, "data");
  await mkdir(join(data, "csharp-provider-store"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const anime = (id: string, source = "anilist") =>
  ({
    source,
    sourceId: id,
    kind: "anime",
    title: `Title ${id}`,
    images: { poster: null, backdrop: null },
    rating: { score: null },
    genres: [],
    year: 2020,
    overview: "",
    status: "airing",
    isSeries: true,
  }) as unknown as MediaItem;
const mangaFile = () =>
  join(data, "csharp-provider-store", "manga-bookmarks.json");
const saveManga = (...ids: string[]) =>
  writeFileSync(
    mangaFile(),
    JSON.stringify({
      version: 1,
      entries: ids.map((id) => ({
        kind: "source",
        source: "mangadex",
        id,
        title: id,
        cover: null,
        savedAt: "2026-01-01T00:00:00Z",
      })),
    }),
  );

/** What sync would send to AniList. */
async function sent(change?: (sync: AniListLibrarySync) => Promise<void>) {
  const queued: AniListChange[] = [];
  const account = {
    status: () => ({ connected: true }),
    listSyncState: () => ({ pending: queued, managed: [], links: [] }),
    queueListChange: async (row: AniListChange) => void queued.push(row),
    syncLists: async () => undefined,
  } as unknown as AniListAccount;
  const sync = new AniListLibrarySync(
    account,
    new NodeDriver(data),
    () => ({
      list: async () => JSON.parse(await readFile(mangaFile(), "utf8")).entries,
      set: async () => undefined,
    }),
    () => undefined,
  );
  await change?.(sync);
  await sync.sync();
  return queued
    .map((row) => `${row.type} ${row.sourceId} ${row.action}`)
    .sort();
}

async function restoreOldLists() {
  const driver = new NodeDriver(data);
  const lists = new AnimePlaylists(() => driver);
  await addToWatchlist(driver, anime("1"));
  await addToWatchlist(driver, anime("2"));
  await addToWatchlist(driver, anime("x", "ext-other"));
  const [playlist] = await lists.mutate({ action: "create", name: "Old list" });
  await lists.mutate({
    action: "add",
    id: playlist!.id,
    entry: { item: anime("3"), provider: "" },
  });
  saveManga("m1", "m2");
  const id = await new Backups(data, join(root, "backups")).create();

  for (const gone of [anime("2"), anime("x", "ext-other")])
    await removeFromWatchlist(driver, gone);
  await lists.mutate({ action: "delete", id: playlist!.id });
  saveManga("m1");

  await new Backups(data, join(root, "backups")).request({
    id,
    parts: ["lists"],
  });
  await new Backups(data, join(root, "backups")).applyRequested();
}

it("does not add restored titles to a connected account", async () => {
  writeFileSync(join(data, "anilist-account.enc"), "signed in");
  await restoreOldLists();
  // Only what was already in the lists before the restore.
  expect(await sent()).toEqual(["ANIME 1 ensure", "MANGA m1 ensure"]);
});

it("still sends what the person changes on a restored title", async () => {
  writeFileSync(join(data, "anilist-account.enc"), "signed in");
  await restoreOldLists();
  expect(
    await sent((sync) => sync.watchlist(anime("2"), "watching")),
  ).toContain("ANIME 2 status");
});

it("syncs everything for someone who signs in afterwards", async () => {
  await restoreOldLists();
  expect(await sent()).toEqual([
    "ANIME 1 ensure",
    "ANIME 2 ensure",
    "ANIME 3 ensure",
    "ANIME x ensure",
    "MANGA m1 ensure",
    "MANGA m2 ensure",
  ]);
});
