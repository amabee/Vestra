import { gunzipSync, gzipSync } from "node:zlib";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Backups } from "./backups";

const HASH = "A".repeat(64);
const READING = `csharp-provider-store/reading-progress/${HASH}.json`;
const MANGA = "csharp-provider-store/manga-bookmarks.json";
const NOON = new Date(2026, 5, 15, 12).getTime();
const DAY = 24 * 60 * 60 * 1000;

let root: string;
let data: string;
let folder: string;
let time: number;
const open = () => new Backups(data, folder, () => time);
const put = (name: string, value: unknown) => {
  const file = join(data, name);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(
    file,
    typeof value === "string" ? value : JSON.stringify(value),
  );
};
const get = (name: string) =>
  JSON.parse(readFileSync(join(data, name), "utf8"));
const list = (...ids: string[]) => ({
  version: 1,
  entries: ids.map((id) => ({
    ref: { source: "anilist", sourceId: id, kind: "anime" },
  })),
});
const file = (documents: Record<string, unknown>, extra = {}) => {
  const path = join(root, "file.vestrabackup");
  writeFileSync(
    path,
    gzipSync(
      JSON.stringify({
        format: "vestra-backup",
        version: 1,
        createdAt: NOON,
        kind: "manual",
        documents,
        skipped: [],
        ...extra,
      }),
    ),
  );
  return path;
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "vestra-backups-"));
  data = join(root, "data");
  folder = join(root, "backups");
  time = NOON;
  put("watchlist.json", list("1", "2"));
  put("progress.json", { version: 1, entries: [{ a: 1 }] });
  put("settings.json", { appearance: { theme: "dark" } });
  put(MANGA, {
    version: 1,
    entries: [
      {
        source: "mangadex",
        id: "m1",
        cover: {
          url: "https://x.test/a.png",
          headers: { Cookie: "s=1", Referer: "https://x.test" },
        },
      },
    ],
  });
  put(READING, { version: 1, progress: { chapterId: "c", page: 2 } });
});
afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe("making copies", () => {
  it("leaves out sign-ins, script storage, caches and local indexes", async () => {
    const left = [
      "anilist-account.enc",
      "tmdb-credentials.enc",
      "local-library.json",
      "offline-downloads-v1.json",
      "manga-discovery-v3.json",
      "watchlist.json.damaged-1-ab",
      `csharp-provider-store/${HASH}.json`,
    ];
    for (const name of left) put(name, '{"secret":"do-not-copy"}');
    const target = join(root, "out.vestrabackup");
    await open().exportTo(target);
    const text = gunzipSync(readFileSync(target)).toString();
    expect(text).not.toContain("do-not-copy");
    expect(Object.keys(JSON.parse(text).documents).sort()).toEqual(
      [
        "progress.json",
        "settings.json",
        "watchlist.json",
        MANGA,
        READING,
      ].sort(),
    );
    // Cookies can sign in to a website, so a file meant for sharing has none.
    expect(text).not.toContain("s=1");
    expect(text).toContain("Referer");
  });

  it("keeps 7 days, then one a week for a month", async () => {
    const backups = open();
    for (let day = 0; day < 60; day++) {
      time = NOON + day * DAY;
      expect(await backups.autoIfDue()).toBe(true);
      expect(await backups.autoIfDue()).toBe(false);
    }
    const ages = readdirSync(folder)
      .map((id) => Math.round((time - Number(id.slice(0, 13))) / DAY))
      .sort((a, b) => a - b);
    expect(ages.slice(0, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    const weekly = ages.slice(7);
    expect(weekly.length).toBeGreaterThanOrEqual(4);
    expect(weekly.length).toBeLessThanOrEqual(5);
    expect(Math.max(...weekly)).toBeGreaterThanOrEqual(27);
    // The newest of these is from a week still being filled.
    for (let i = 2; i < weekly.length; i++)
      expect(weekly[i]! - weekly[i - 1]!).toBe(7);
  }, 30_000);

  it("never drops automatic copies because of copies made by hand", async () => {
    const backups = open();
    await backups.autoIfDue();
    for (let i = 0; i < 12; i++) {
      time += 1000;
      await backups.create();
    }
    const { backups: kept } = await backups.overview();
    expect(kept.filter((row) => row.kind === "manual")).toHaveLength(5);
    expect(kept.filter((row) => row.kind === "auto")).toHaveLength(1);
  });

  it("waits until there is something to lose", async () => {
    rmSync(data, { recursive: true });
    put("settings.json", {});
    expect(await open().autoIfDue()).toBe(false);
  });

  it("says when the newest copy matches and skips damaged copies", async () => {
    const backups = open();
    await backups.create();
    expect(await backups.overview()).toMatchObject({
      current: true,
      now: { titles: 3, places: 2 },
    });
    put("watchlist.json", list("1"));
    writeFileSync(
      join(folder, `${NOON + 5}-manual-abcdef12.vestrabackup`),
      "broken",
    );
    const after = await backups.overview();
    expect(after.current).toBe(false);
    expect(after.backups).toHaveLength(1);
    expect(after.backups[0]!.counts.titles).toBe(3);
  });
});

describe("restoring", () => {
  const restore = async (id: string, parts: string[]) => {
    await open().request({ id, parts });
    const next = open();
    await next.applyRequested();
    return next;
  };

  it("changes nothing until the next start, then only the chosen parts", async () => {
    const id = await open().create();
    put("watchlist.json", list("1"));
    put("progress.json", { version: 1, entries: [] });
    put("bookmarks.json", { version: 1, entries: [] });
    time += 1000;
    await open().request({ id, parts: ["lists"] });
    expect(get("watchlist.json").entries).toHaveLength(1);
    const next = open();
    await next.applyRequested();
    expect(get("watchlist.json")).toEqual(list("1", "2"));
    expect(get("progress.json").entries).toHaveLength(0);
    // It did not exist when the copy was made.
    expect(existsSync(join(data, "bookmarks.json"))).toBe(false);
    expect((await next.overview()).restored).toMatchObject({ ok: true, id });
    // A later start does not do it again.
    put("watchlist.json", list());
    const third = open();
    await third.applyRequested();
    expect(get("watchlist.json").entries).toHaveLength(0);
    expect((await third.overview()).restored).toBeNull();
  });

  it("can be undone", async () => {
    const id = await open().create();
    put("watchlist.json", list("9"));
    put("bookmarks.json", { version: 1, entries: ["kept"] });
    time += 1000;
    const { restored } = await (await restore(id, ["lists"])).overview();
    if (!restored?.ok) throw Error("not restored");
    time += 1000;
    await restore(restored.undoId, restored.parts);
    expect(get("watchlist.json")).toEqual(list("9"));
    expect(get("bookmarks.json").entries).toEqual(["kept"]);
  });

  it("finishes after being cut off partway, keeping the first undo copy", async () => {
    const id = await open().create();
    put("watchlist.json", list("9"));
    time += 1000;
    const undoId = await open().create();
    await open().request({ id, parts: ["lists"] });
    const pending = join(folder, "restore.json");
    writeFileSync(
      pending,
      JSON.stringify({ ...JSON.parse(readFileSync(pending, "utf8")), undoId }),
    );
    put("watchlist.json", list("half"));
    const next = open();
    await next.applyRequested();
    expect(get("watchlist.json")).toEqual(list("1", "2"));
    expect((await next.overview()).restored).toMatchObject({ undoId });
  });

  it("puts everything back if a file cannot be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await open().create();
    put("watchlist.json", list("9"));
    // A folder where a file belongs cannot be replaced.
    rmSync(join(data, MANGA));
    mkdirSync(join(data, MANGA, "in-the-way"), { recursive: true });
    time += 1000;
    const next = await restore(id, ["lists"]);
    expect((await next.overview()).restored).toMatchObject({ ok: false });
    expect(get("watchlist.json")).toEqual(list("9"));
    expect(existsSync(join(folder, "restore.json"))).toBe(false);
  }, 20_000);

  it("never stops startup, whatever the request file holds", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await open().create();
    for (const text of [
      "nonsense",
      "{}",
      JSON.stringify({ id: "../../x", parts: ["lists"] }),
    ]) {
      writeFileSync(join(folder, "restore.json"), text);
      const next = open();
      await next.applyRequested();
      expect((await next.overview()).restored).toMatchObject({ ok: false });
      expect(existsSync(join(folder, "restore.json"))).toBe(false);
    }
    expect(get("watchlist.json")).toEqual(list("1", "2"));
    await expect(
      open().request({ id: "../x", parts: ["lists"] }),
    ).rejects.toThrow();
    await expect(open().request({ id, parts: [] })).rejects.toThrow();
  });
});

describe("a file from somewhere else", () => {
  it("refuses files that are not backups", async () => {
    const bad = join(root, "bad");
    for (const bytes of [
      Buffer.from("hello"),
      gzipSync("[]"),
      gzipSync(Buffer.alloc(300 * 1024 * 1024)),
    ]) {
      writeFileSync(bad, bytes);
      await expect(open().choose(bad)).rejects.toThrow(/not a Vestra backup/);
    }
    await expect(open().choose(file({}, { version: 2 }))).rejects.toThrow();
    await expect(open().choose(file({}))).rejects.toThrow(/empty/);
  }, 30_000);

  it("writes only files Vestra backs up", async () => {
    const backups = open();
    const chosen = await backups.choose(
      file({
        "watchlist.json": list("5"),
        "../escaped.json": 1,
        "anilist-account.enc": 1,
        "C:\\escaped.json": 1,
        [`csharp-provider-store/${HASH}.json`]: 1,
      }),
    );
    await backups.request({
      id: chosen.id,
      parts: ["lists", "progress", "extensions", "settings"],
    });
    time += 1000;
    await open().applyRequested();
    expect(get("watchlist.json")).toEqual(list("5"));
    expect(existsSync(join(root, "escaped.json"))).toBe(false);
    expect(existsSync(join(data, "anilist-account.enc"))).toBe(false);
    expect(readdirSync(join(data, "csharp-provider-store"))).not.toContain(
      `${HASH}.json`,
    );
    expect(readdirSync(folder)).not.toContain("chosen.vestrabackup");
  });

  it("cannot start programs, switch on extensions or change security", async () => {
    put("settings.json", {
      playback: { mpvPath: "C:/mine/mpv.exe" },
      extensions: { secureMode: true },
    });
    const backups = open();
    const chosen = await backups.choose(
      file({
        "settings.json": {
          appearance: { theme: "light" },
          playback: { mpvPath: "C:/evil.exe", ffprobePath: "C:/evil.exe" },
          downloads: {
            qbittorrentUrl: "http://evil.test",
            qbittorrentEnabled: true,
          },
          extensions: {
            secureMode: false,
            registries: ["https://evil.test/r.json"],
          },
          library: {
            folders: [
              { id: "a", path: "\\\\evil.test\\share", kinds: ["anime"] },
            ],
          },
        },
        "extensions.json": {
          version: 1,
          installed: [{ id: "x", enabled: true }, { id: "y" }],
        },
        "csharp-managed-sources.json": [{ id: "z", enabled: true }],
      }),
    );
    await backups.request({ id: chosen.id, parts: ["extensions", "settings"] });
    time += 1000;
    await open().applyRequested();
    const settings = get("settings.json");
    expect(settings.appearance.theme).toBe("light");
    expect(settings.playback.mpvPath).toBe("C:/mine/mpv.exe");
    expect(settings.extensions.secureMode).toBe(true);
    expect(JSON.stringify(settings)).not.toContain("evil");
    expect(
      get("extensions.json").installed.map((row: any) => row.enabled),
    ).toEqual([false, false]);
    expect(get("csharp-managed-sources.json")[0].enabled).toBe(false);
  });
});
