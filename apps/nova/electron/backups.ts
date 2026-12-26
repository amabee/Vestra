import { randomUUID } from "node:crypto";
import { readFile, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual, promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import {
  NodeDriver,
  editDocument,
  replaceFile,
  whenFree,
  type StorageDriver,
} from "@vestra/storage";
import { recoverSettings } from "@vestra/types";
import { z } from "zod";
import {
  BACKUP_PARTS,
  type BackupCounts,
  type BackupInfo,
  type BackupKind,
  type BackupOverview,
  type BackupPart,
} from "../shared/backups";
import { changeKey } from "./anilist-sync";

/**
 * Copies of everything a person would miss.
 *
 * Only the files named here are ever copied or replaced. Left out on purpose:
 * sign-ins (they are encrypted for this Windows account), what source scripts
 * store for themselves, caches, and the indexes of files on this computer,
 * which describe the disk rather than the person.
 */
const FILES: Record<BackupPart, RegExp[]> = {
  lists: [
    /^(watchlist|bookmarks|anime-playlists-v1|continue-shelf-dismissals-v1|manga-provider-mappings-v1)\.json$/,
    /^csharp-provider-store\/manga-bookmarks\.json$/,
  ],
  progress: [
    /^(progress|history|offline-manga-progress-v1)\.json$/,
    /^manga-(chapters|progress)-[0-9a-f]{40}\.json$/,
    /^csharp-provider-store\/reading-progress\/[0-9A-F]{64}\.json$/,
  ],
  extensions: [
    /^(extensions|csharp-managed-sources|ext-src-[0-9a-f]{48})\.json$/,
  ],
  settings: [/^settings\.json$/],
};
const FOLDERS = [
  "",
  "csharp-provider-store/",
  "csharp-provider-store/reading-progress/",
];
const partOf = (name: string) =>
  BACKUP_PARTS.find((part) => FILES[part].some((test) => test.test(name)));

const MAX_FILE = 64 * 1024 * 1024;
const MAX_CONTENTS = 256 * 1024 * 1024;
const EXTENSION = ".vestrabackup";
const NAME = /^(\d{13})-(auto|manual|before)-[0-9a-f]{8}\.vestrabackup$/;
/** A file the person chose, checked and waiting to be restored. */
const CHOSEN = "chosen.vestrabackup";
const PENDING = "restore.json";
const DAY = 24 * 60 * 60 * 1000;

const backupSchema = z.object({
  format: z.literal("vestra-backup"),
  version: z.literal(1),
  createdAt: z.number().int().nonnegative(),
  kind: z.enum(["auto", "manual", "before"]),
  /** By path inside the data folder. */
  documents: z
    .record(z.string().max(200), z.unknown())
    .refine((value) => Object.keys(value).length <= 50_000),
  /** Present but unreadable when the copy was made, so a restore leaves them. */
  skipped: z.array(z.string().max(200)).default([]),
});
type Backup = z.infer<typeof backupSchema>;
type Documents = Backup["documents"];

const pendingSchema = z.object({
  id: z.string(),
  parts: z.array(z.enum(BACKUP_PARTS)).min(1),
  undoId: z.string().optional(),
});

const zip = promisify(gzip);
const unzip = promisify(gunzip);

const rows = (value: unknown, key: string): unknown[] => {
  const list = (value as Record<string, unknown> | undefined)?.[key];
  return Array.isArray(list)
    ? list
    : list && typeof list === "object"
      ? Object.values(list)
      : [];
};

function countsOf(documents: Documents): BackupCounts {
  const names = Object.keys(documents);
  const managed = documents["csharp-managed-sources.json"];
  return {
    titles:
      rows(documents["watchlist.json"], "entries").length +
      rows(documents["csharp-provider-store/manga-bookmarks.json"], "entries")
        .length,
    playlists: rows(documents["anime-playlists-v1.json"], "playlists").length,
    places:
      rows(documents["progress.json"], "entries").length +
      Object.keys(documents["offline-manga-progress-v1.json"] ?? {}).length +
      names.filter((name) => name.includes("/reading-progress/")).length,
    extensions:
      rows(documents["extensions.json"], "installed").length +
      (Array.isArray(managed) ? managed.length : 0),
  };
}

/** The titles AniList sync would look at, in the form it uses to name them. */
function titlesOf(documents: Documents): string[] {
  const named = z.object({ source: z.string(), sourceId: z.string() });
  const anime = [
    ...rows(documents["watchlist.json"], "entries").map(
      (row) => (row as { ref?: unknown } | null)?.ref,
    ),
    ...rows(documents["anime-playlists-v1.json"], "playlists")
      .flatMap((list) => rows(list, "items"))
      .map((row) => (row as { item?: unknown } | null)?.item),
  ].flatMap((ref) => {
    const parsed = named.safeParse(ref);
    return parsed.success ? [changeKey({ type: "ANIME", ...parsed.data })] : [];
  });
  const manga = rows(
    documents["csharp-provider-store/manga-bookmarks.json"],
    "entries",
  ).flatMap((row) => {
    const parsed = z
      .object({ source: z.string(), id: z.string() })
      .safeParse(row);
    return parsed.success
      ? [
          changeKey({
            type: "MANGA",
            source: parsed.data.source,
            sourceId: parsed.data.id,
          }),
        ]
      : [];
  });
  return [...anime, ...manga];
}

const RESTORED_TITLES = "anilist-restored-v1";
const restoredTitlesSchema = z.object({
  version: z.literal(1),
  keys: z.array(z.string().max(8192)),
});
const NO_TITLES = { version: 1 as const, keys: [] as string[] };

/**
 * Titles that came back from a copy while AniList was connected.
 *
 * Sync adds any saved title it has not seen to the person's AniList account.
 * Bringing back an old list must not do that behind their back.
 */
export async function restoredTitles(
  driver: StorageDriver,
): Promise<Set<string>> {
  const parsed = restoredTitlesSchema.safeParse(
    await driver.read(RESTORED_TITLES),
  );
  return new Set(parsed.success ? parsed.data.keys : []);
}

const withoutKeys = (value: unknown, drop: RegExp): unknown => {
  if (Array.isArray(value)) return value.map((row) => withoutKeys(row, drop));
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !drop.test(key))
      .map(([key, row]) => [key, withoutKeys(row, drop)]),
  );
};

/** Cover requests can carry a session with a website; a shared file must not. */
const forSharing = (documents: Documents): Documents =>
  Object.fromEntries(
    Object.entries(documents).map(([name, value]) => [
      name,
      name.startsWith("csharp-provider-store/")
        ? withoutKeys(value, /^(cookie|authorization)$/i)
        : value,
    ]),
  );

/**
 * A chosen file can come from anyone, so it gets no more trust than a download.
 *
 * Extensions arrive switched off, because the copy also decides which
 * permissions they hold. Anything that names a program to run or a server to
 * sign in to stays as it is on this computer, and so do security choices and
 * pictures, which are paths on another disk.
 */
function fromOutside(documents: Documents, here: Documents): Documents {
  const off = (row: unknown) => ({ ...(row as object), enabled: false });
  const next = { ...documents };
  const installed = next["extensions.json"];
  if (installed !== undefined)
    next["extensions.json"] = {
      version: 1,
      installed: rows(installed, "installed").map(off),
    };
  const managed = next["csharp-managed-sources.json"];
  if (managed !== undefined)
    next["csharp-managed-sources.json"] = Array.isArray(managed)
      ? managed.map(off)
      : [];
  if (next["settings.json"] !== undefined) {
    const settings = recoverSettings(next["settings.json"]);
    const mine = recoverSettings(here["settings.json"]);
    next["settings.json"] = {
      ...settings,
      app: { ...settings.app, setup: mine.app.setup },
      extensions: mine.extensions,
      playback: {
        ...settings.playback,
        mpvPath: mine.playback.mpvPath,
        ffprobePath: mine.playback.ffprobePath,
      },
      downloads: {
        ...settings.downloads,
        qbittorrentEnabled: mine.downloads.qbittorrentEnabled,
        qbittorrentUrl: mine.downloads.qbittorrentUrl,
      },
      mediaServer: mine.mediaServer,
      library: {
        ...settings.library,
        // Opening a network path hands Windows sign-in details to that server.
        folders: settings.library.folders.filter(
          ({ path }) => !/^[\\/]{2}/.test(path),
        ),
      },
      appearance: {
        ...settings.appearance,
        backgroundImage: mine.appearance.backgroundImage,
        bannerImage: mine.appearance.bannerImage,
      },
    };
  }
  return next;
}

export class Backups {
  private readonly known = new Map<string, BackupInfo>();
  private work: Promise<unknown> = Promise.resolve();
  private failed = false;
  private restored: BackupOverview["restored"] = null;

  constructor(
    private readonly dataDir: string,
    private readonly folder: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** One at a time, so copies and clean-ups never see each other half done. */
  private inTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.work.then(task);
    this.work = result.catch(() => undefined);
    return result;
  }

  private async collect(): Promise<Pick<Backup, "documents" | "skipped">> {
    const documents: Documents = {};
    const skipped: string[] = [];
    for (const folder of FOLDERS) {
      const names = await readdir(join(this.dataDir, folder)).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return [];
          throw error;
        },
      );
      for (const file of names.sort()) {
        const name = folder + file;
        if (!partOf(name)) continue;
        try {
          documents[name] = JSON.parse(
            await whenFree(() => readFile(join(this.dataDir, name), "utf8")),
          );
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== "ENOENT")
            skipped.push(name);
        }
      }
    }
    return { documents, skipped };
  }

  private async save(id: string, backup: Backup) {
    await replaceFile(join(this.folder, id), await zip(JSON.stringify(backup)));
  }

  private async open(file: string): Promise<Backup> {
    if ((await stat(file)).size > MAX_FILE)
      throw Error("This file is too large to be a Vestra backup.");
    let backup: Backup;
    try {
      const bytes = await unzip(await whenFree(() => readFile(file)), {
        maxOutputLength: MAX_CONTENTS,
      });
      backup = backupSchema.parse(JSON.parse(bytes.toString("utf8")));
    } catch {
      throw Error("This is not a Vestra backup, or the file is damaged.");
    }
    // Whatever the file says, only names Vestra itself backs up get through.
    backup.documents = Object.fromEntries(
      Object.entries(backup.documents).filter(([name]) => partOf(name)),
    );
    return backup;
  }

  private path(id: string) {
    if (id !== CHOSEN && !NAME.test(id)) throw Error("Choose a backup again.");
    return join(this.folder, id);
  }

  private async ids(): Promise<string[]> {
    const names = await readdir(this.folder).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return [];
        throw error;
      },
    );
    return names
      .filter((name) => NAME.test(name))
      .sort()
      .reverse();
  }

  private async make(kind: BackupKind, protect: string[] = []) {
    const { documents, skipped } = await this.collect();
    const createdAt = this.now();
    const id = `${String(createdAt).padStart(13, "0")}-${kind}-${randomUUID().slice(0, 8)}${EXTENSION}`;
    await this.save(id, {
      format: "vestra-backup",
      version: 1,
      createdAt,
      kind,
      documents,
      skipped,
    });
    await this.prune([id, ...protect]).catch(() => undefined);
    return id;
  }

  create(kind: "auto" | "manual" = "manual") {
    return this.inTurn(() => this.make(kind));
  }

  /**
   * Automatic copies: the newest of each of the last 7 days, then the newest of
   * each week for a month. Copies someone asked for never push those out, so a
   * press after something went missing cannot cost them the copy they need.
   */
  private async prune(protect: string[]) {
    const keep = new Set(protect);
    const periods = new Set<string>();
    const left = { manual: 5, before: 3 };
    for (const id of await this.ids()) {
      const [, time, kind] = NAME.exec(id)!;
      if (kind === "manual" || kind === "before") {
        if (left[kind]-- > 0) keep.add(id);
        continue;
      }
      const at = new Date(Number(time));
      at.setHours(12, 0, 0, 0);
      const today = new Date(this.now());
      today.setHours(12, 0, 0, 0);
      const age = Math.round((today.getTime() - at.getTime()) / DAY);
      // Fixed weeks. Counting back from today would move every copy along each
      // day, and none would live long enough to become the older ones.
      const week = Math.floor(at.getTime() / (7 * DAY));
      const period = age < 7 ? `day ${age}` : age < 35 ? `week ${week}` : "";
      if (!period || periods.has(period)) continue;
      periods.add(period);
      keep.add(id);
    }
    for (const id of await this.ids()) {
      if (keep.has(id)) continue;
      await rm(join(this.folder, id), { force: true });
      this.known.delete(id);
    }
  }

  /** Make today's automatic copy if there is none yet. */
  autoIfDue(): Promise<boolean> {
    return this.inTurn(async () => {
      try {
        const newest = (await this.ids()).find((id) => id.includes("-auto-"));
        const day = (time: number) => new Date(time).toDateString();
        if (newest && day(Number(newest.slice(0, 13))) === day(this.now()))
          return false;
        const counts = countsOf((await this.collect()).documents);
        // A new install has nothing to lose yet.
        if (!Object.values(counts).some(Boolean)) return false;
        await this.make("auto");
        this.failed = false;
        return true;
      } catch (error) {
        this.failed = true;
        throw error;
      }
    });
  }

  overview(): Promise<BackupOverview> {
    return this.inTurn(async () => {
      const backups: BackupInfo[] = [];
      const here = await this.collect();
      let current = false;
      for (const id of await this.ids()) {
        let info = this.known.get(id);
        // After a restore, things match the copy it came from.
        const compare =
          backups.length === 0 ||
          (this.restored?.ok && this.restored.id === id);
        if (!info || compare) {
          // One bad copy must not hide the good ones.
          const backup = await this.open(this.path(id)).catch(() => null);
          if (!backup) continue;
          info = {
            id,
            createdAt: backup.createdAt,
            kind: backup.kind,
            counts: countsOf(backup.documents),
          };
          this.known.set(id, info);
          if (compare)
            current ||= isDeepStrictEqual(backup.documents, here.documents);
        }
        backups.push(info);
      }
      return {
        backups,
        now: countsOf(here.documents),
        current,
        failed: this.failed,
        restored: this.restored,
      };
    });
  }

  /** Write everything to one file outside Vestra. */
  exportTo(file: string) {
    return this.inTurn(async () => {
      const { documents, skipped } = await this.collect();
      await replaceFile(
        file,
        await zip(
          JSON.stringify({
            format: "vestra-backup",
            version: 1,
            createdAt: this.now(),
            kind: "manual",
            documents: forSharing(documents),
            skipped,
          } satisfies Backup),
        ),
      );
    });
  }

  /** Check a file the person picked and hold it ready. Nothing changes yet. */
  choose(file: string): Promise<BackupInfo> {
    return this.inTurn(async () => {
      const backup = await this.open(file);
      if (!Object.keys(backup.documents).length)
        throw Error("This backup is empty.");
      await this.save(CHOSEN, backup);
      return {
        id: CHOSEN,
        createdAt: backup.createdAt,
        kind: backup.kind,
        counts: countsOf(backup.documents),
      };
    });
  }

  /**
   * Ask for a copy to be restored when Vestra next starts.
   *
   * By then nothing is running that holds the old data in memory and would
   * write it back.
   */
  async request(raw: unknown): Promise<void> {
    const { id, parts } = pendingSchema.omit({ undoId: true }).parse(raw);
    return this.inTurn(async () => {
      await this.open(this.path(id));
      await replaceFile(
        join(this.folder, PENDING),
        JSON.stringify({ id, parts: [...new Set(parts)] }),
      );
    });
  }

  private async write(backup: Backup, parts: readonly BackupPart[]) {
    const mine = (name: string) => {
      const part = partOf(name);
      return !!part && parts.includes(part);
    };
    const here = await this.collect();
    // Added and changed files first: stopping halfway then loses nothing.
    for (const [name, value] of Object.entries(backup.documents))
      if (mine(name) && !isDeepStrictEqual(value, here.documents[name]))
        await replaceFile(
          join(this.dataDir, name),
          `${JSON.stringify(value, null, name.includes("/") ? 0 : 2)}\n`,
        );
    for (const name of [...Object.keys(here.documents), ...here.skipped])
      if (
        mine(name) &&
        !(name in backup.documents) &&
        !backup.skipped.includes(name)
      )
        await rm(join(this.dataDir, name), { force: true });
  }

  sessionRestored() {
    return this.restored;
  }

  /** Run before anything reads the data folder. Never throws. */
  async applyRequested(): Promise<void> {
    const file = join(this.folder, PENDING);
    let createdAt = 0;
    let undoId: string | undefined;
    let parts: BackupPart[] = [];
    try {
      const raw = await readFile(file, "utf8").catch(() => null);
      if (raw === null) return;
      const pending = pendingSchema.parse(JSON.parse(raw));
      parts = pending.parts;
      undoId = pending.undoId;
      const backup = await this.open(this.path(pending.id));
      createdAt = backup.createdAt;
      // Already there if Vestra was closed partway through; that copy is the
      // one that shows how things were.
      if (!undoId) {
        undoId = await this.make("before", [pending.id]);
        await replaceFile(file, JSON.stringify({ ...pending, undoId }));
      }
      const before = await this.open(this.path(undoId));
      const documents =
        pending.id === CHOSEN
          ? fromOutside(backup.documents, before.documents)
          : backup.documents;
      if (parts.includes("lists"))
        await this.rememberTitles(before.documents, documents);
      await this.write({ ...backup, documents }, parts);
      this.restored = { ok: true, id: pending.id, createdAt, undoId, parts };
    } catch (error) {
      console.error("[backups] could not restore a copy", error);
      if (undoId)
        await this.open(this.path(undoId))
          .then((before) => this.write(before, parts))
          .catch((cause) =>
            console.error("[backups] could not undo a failed restore", cause),
          );
      this.restored = { ok: false, createdAt };
    } finally {
      await rm(file, { force: true }).catch(() => undefined);
      await rm(join(this.folder, CHOSEN), { force: true }).catch(
        () => undefined,
      );
    }
  }

  private async rememberTitles(before: Documents, after: Documents) {
    // Only a signed-in account can be changed. Someone who signs in later is
    // asking for the lists they have to be synced.
    const connected = await stat(
      join(this.dataDir, "anilist-account.enc"),
    ).then(
      () => true,
      () => false,
    );
    if (!connected) return;
    const had = new Set(titlesOf(before));
    const added = titlesOf(after).filter((key) => !had.has(key));
    if (!added.length) return;
    await editDocument(
      new NodeDriver(this.dataDir),
      RESTORED_TITLES,
      restoredTitlesSchema,
      NO_TITLES,
      ({ keys }) => ({
        version: 1 as const,
        keys: [...new Set([...keys, ...added])],
      }),
    );
  }
}

export const backupFileName = (time: number) => {
  const at = new Date(time);
  const two = (value: number) => String(value).padStart(2, "0");
  return `Vestra backup ${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}${EXTENSION}`;
};
