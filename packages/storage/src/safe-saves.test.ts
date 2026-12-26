import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { mediaItemSchema, type MediaItem, type MediaRef } from "@vestra/types";
import { MemoryDriver, editDocument, type StorageDriver } from "./driver";
import { NodeDriver } from "./node-driver";
import {
  addHistoryEntry,
  addToWatchlist,
  editSettings,
  getAllProgress,
  getBookmarks,
  getHistory,
  getSettings,
  getWatchlist,
  removeFromWatchlist,
  saveProgress,
  toggleBookmark,
  toggleWatchlist,
} from "./repositories";

const ref = (id: number): MediaRef => ({
  source: "anilist",
  kind: "anime",
  sourceId: String(id),
});
const item = (id: number): MediaItem =>
  mediaItemSchema.parse({
    ...ref(id),
    id: `anilist:${id}`,
    title: `Title ${id}`,
    images: {},
    rating: {},
  });
const watch = (driver: StorageDriver, id: number) =>
  saveProgress(driver, {
    ref: ref(id),
    positionSeconds: 50,
    durationSeconds: 100,
  });
const range = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => from + index);

let root: string;
let driver: NodeDriver;
const file = (key: string) => path.join(root, `${key}.json`);
const load = async (key: string) =>
  JSON.parse(await readFile(file(key), "utf8"));
const kept = async () =>
  (await readdir(root)).filter((name) => name.includes(".damaged-"));

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "vestra-saves-"));
  driver = new NodeDriver(root);
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("changes made at the same moment", () => {
  it("keeps every one, across lists and across drivers on one folder", async () => {
    const other = new NodeDriver(root);
    await Promise.all(
      range(1, 30).flatMap((id) => {
        const target = id % 2 ? driver : other;
        return [
          watch(target, id),
          addToWatchlist(target, item(id)),
          toggleBookmark(target, ref(id)),
          addHistoryEntry(target, { item: item(id) }),
        ];
      }),
    );
    expect(Object.keys(await getAllProgress(driver))).toHaveLength(30);
    expect(Object.keys(await getBookmarks(driver))).toHaveLength(30);
    expect(await getWatchlist(driver)).toHaveLength(30);
    expect(await getHistory(driver)).toHaveLength(30);
  });

  it("applies adds, removals and toggles in order", async () => {
    const [, , toggledOff, toggledOn] = await Promise.all([
      addToWatchlist(driver, item(1)),
      addToWatchlist(driver, item(2)),
      toggleWatchlist(driver, item(1)),
      toggleWatchlist(driver, item(1)),
      removeFromWatchlist(driver, ref(2)),
    ]);
    expect(toggledOff.inWatchlist).toBe(false);
    expect(toggledOn.inWatchlist).toBe(true);
    expect((await getWatchlist(driver)).map((row) => row.ref)).toEqual([
      ref(1),
    ]);
  });

  it("works for a driver without its own queue, and after a failure", async () => {
    const memory = new MemoryDriver();
    const schema = z.object({ count: z.number() });
    const add = (fail = false) =>
      editDocument(memory, "counter", schema, { count: 0 }, async (doc) => {
        await Promise.resolve();
        if (fail) throw Error("stopped");
        return { count: doc.count + 1 };
      });
    const results = await Promise.allSettled([add(), add(true), add(), add()]);
    expect(results.map((row) => row.status)).toEqual([
      "fulfilled",
      "rejected",
      "fulfilled",
      "fulfilled",
    ]);
    expect(await memory.read("counter")).toEqual({ count: 3 });
  });

  it("does not let settings changes undo each other", async () => {
    await Promise.all([
      editSettings(driver, (now) => ({
        ...now,
        privacy: { ...now.privacy, trackHistory: false },
      })),
      editSettings(driver, (now) => ({
        ...now,
        playback: { ...now.playback, markWatchedAt: 0.8 },
      })),
    ]);
    const saved = await getSettings(driver);
    expect(saved.privacy.trackHistory).toBe(false);
    expect(saved.playback.markWatchedAt).toBe(0.8);
  });
});

describe("damaged files", () => {
  it("drops only the bad entry and keeps a copy of the original", async () => {
    for (const id of range(1, 21)) await watch(driver, id);
    const doc = await load("progress");
    Object.values<Record<string, unknown>>(doc.entries)[0]!.updatedAt = "bad";
    const damaged = JSON.stringify(doc);
    await writeFile(file("progress"), damaged);

    expect(Object.keys(await getAllProgress(driver))).toHaveLength(20);
    // Looking is not a reason to touch the file.
    expect(await readFile(file("progress"), "utf8")).toBe(damaged);

    await watch(driver, 99);
    expect(Object.keys((await load("progress")).entries)).toHaveLength(21);
    const [copy, ...more] = await kept();
    expect(more).toEqual([]);
    expect(await readFile(path.join(root, copy!), "utf8")).toBe(damaged);

    await watch(driver, 100);
    expect(await kept()).toHaveLength(1);
  });

  it("drops several bad list entries without touching their neighbours", async () => {
    for (const id of range(1, 6)) await addToWatchlist(driver, item(id));
    const doc = await load("watchlist");
    doc.entries[1].addedAt = "bad";
    doc.entries[2] = null;
    doc.entries[5].ref.kind = 7;
    await writeFile(file("watchlist"), JSON.stringify(doc));
    expect((await getWatchlist(driver)).map((row) => row.ref.sourceId)).toEqual(
      ["6", "3", "2"],
    );
  });

  it("sets aside a file that is not JSON instead of replacing it", async () => {
    await writeFile(file("progress"), "\0\0\0\0");
    const [first, second] = await Promise.all([
      getAllProgress(driver),
      getAllProgress(driver),
    ]);
    expect([first, second]).toEqual([{}, {}]);
    await watch(driver, 1);
    expect(Object.keys((await load("progress")).entries)).toHaveLength(1);
    const copies = await kept();
    expect(copies).toHaveLength(1);
    expect(await readFile(path.join(root, copies[0]!), "utf8")).toBe(
      "\0\0\0\0",
    );
    expect(await driver.list()).toEqual(["progress"]);
  });

  it("keeps a copy of settings with a bad value and resets only that value", async () => {
    await editSettings(driver, (now) => ({
      ...now,
      privacy: { ...now.privacy, trackHistory: false },
    }));
    const doc = await load("settings");
    doc.playback.markWatchedAt = "bad";
    await writeFile(file("settings"), JSON.stringify(doc));
    const saved = await editSettings(driver, (now) => now);
    expect(saved.privacy.trackHistory).toBe(false);
    expect(await kept()).toHaveLength(1);
  });

  it("never gives two callers the same empty list to change", async () => {
    await watch(new MemoryDriver(), 1);
    expect(await getAllProgress(new MemoryDriver())).toEqual({});
  });
});

describe("files that cannot be read", () => {
  const broken = (code: string) => {
    let writes = 0;
    const failing: StorageDriver = {
      read: () => Promise.reject(Object.assign(Error(code), { code })),
      write: async () => void writes++,
      remove: async () => {},
      list: async () => [],
    };
    return { failing, writes: () => writes };
  };

  it("refuses to save over them", async () => {
    const { failing, writes } = broken("EIO");
    await expect(addToWatchlist(failing, item(1))).rejects.toThrow("EIO");
    await expect(watch(failing, 1)).rejects.toThrow("EIO");
    await expect(editSettings(failing, (now) => now)).rejects.toThrow("EIO");
    await expect(getWatchlist(failing)).rejects.toThrow("EIO");
    expect(writes()).toBe(0);
  });

  it("writes nothing when the damaged original cannot be copied", async () => {
    await driver.write("watchlist", { version: 1, entries: [null] });
    const before = await readFile(file("watchlist"), "utf8");
    driver.preserve = () => Promise.reject(Error("disk full"));
    await expect(addToWatchlist(driver, item(1))).rejects.toThrow("disk full");
    expect(await readFile(file("watchlist"), "utf8")).toBe(before);
  });
});
