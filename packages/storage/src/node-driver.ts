import { randomUUID } from "node:crypto";
import {
  constants,
  copyFile,
  mkdir,
  open,
  readFile,
  readdir,
  rename,
  rm,
} from "node:fs/promises";
import path from "node:path";

import { assertSafeKey, runInTurn, type StorageDriver } from "./driver";

/**
 * Queues shared by every driver in this process, by file. Two drivers opened on
 * the same folder would otherwise each have a queue and still overwrite each
 * other. Changes have their own, because a change writes while it holds its turn.
 */
const writes = new Map<string, Promise<unknown>>();
const changes = new Map<string, Promise<unknown>>();

/** Virus scanners and backup tools briefly hold files open on Windows. */
const BUSY = new Set(["EBUSY", "EPERM", "EACCES", "EMFILE", "ENFILE"]);
const RETRY_DELAYS_MS = [20, 60, 180];

/** Retry while something else briefly holds the file. */
export async function whenFree<T>(task: () => Promise<T>): Promise<T> {
  for (const delay of RETRY_DELAYS_MS) {
    try {
      return await task();
    } catch (error) {
      if (!BUSY.has((error as NodeJS.ErrnoException).code ?? "")) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return task();
}

/** Replace a file in one step, so it is always either the old or the new one. */
export async function replaceFile(
  file: string,
  contents: string | Uint8Array,
): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tempFile = `${file}.${randomUUID()}.tmp`;
  try {
    // Flushed before the rename, or a power cut can leave the new name
    // pointing at a file whose contents never reached the disk.
    const handle = await open(tempFile, "w");
    try {
      await handle.writeFile(contents, "utf8");
      await handle.sync();
    } finally {
      await handle.close();
    }
    // rename is atomic on the same filesystem, so readers see either the
    // old file or the new one, never a partial write.
    await whenFree(() => rename(tempFile, file));
  } catch (error) {
    await rm(tempFile, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Not a `.json` name, so a kept copy is never listed as a document. */
const damagedName = (file: string) =>
  `${file}.damaged-${Date.now()}-${randomUUID().slice(0, 8)}`;

/**
 * Filesystem JSON driver.
 *
 * Writes are atomic (temp file + rename) and serialised per key, so a crash or
 * two concurrent writers can never leave a half-written document on disk.
 */
export class NodeDriver implements StorageDriver {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private pathFor(key: string): string {
    assertSafeKey(key);
    const target = path.join(this.baseDir, `${key}.json`);

    // Defence in depth: even with a validated key, confirm the resolved path
    // stays inside the data directory before touching the filesystem.
    const resolved = path.resolve(target);
    if (resolved !== target || !resolved.startsWith(this.baseDir + path.sep)) {
      throw new Error(
        `Refusing to access path outside the data directory: ${key}`,
      );
    }

    return resolved;
  }

  exclusive<T>(key: string, task: () => Promise<T>): Promise<T> {
    return runInTurn(changes, this.pathFor(key), task);
  }

  async preserve(key: string): Promise<void> {
    const file = this.pathFor(key);
    await whenFree(() =>
      copyFile(file, damagedName(file), constants.COPYFILE_EXCL),
    );
  }

  /** Move a file that is not JSON out of the way, unless it was just replaced. */
  private setAside(file: string, seen: string): Promise<void> {
    return runInTurn(writes, file, async () => {
      const now = await whenFree(() => readFile(file, "utf8")).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return null;
          throw error;
        },
      );
      if (now === seen) await whenFree(() => rename(file, damagedName(file)));
    });
  }

  async read(key: string): Promise<unknown | null> {
    const file = this.pathFor(key);

    let raw: string;
    try {
      raw = await whenFree(() => readFile(file, "utf8"));
    } catch (error) {
      // A missing file is a normal empty state, not an error.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }

    try {
      return JSON.parse(raw) as unknown;
    } catch {
      // Callers start again from empty and will write a new file here, so the
      // damaged one is kept beside it. If that fails, so does the read.
      await this.setAside(file, raw);
      return null;
    }
  }

  async write(key: string, value: unknown): Promise<void> {
    const file = this.pathFor(key);

    return runInTurn(writes, file, async () => {
      await replaceFile(file, `${JSON.stringify(value, null, 2)}\n`);
    });
  }

  async remove(key: string): Promise<void> {
    const file = this.pathFor(key);
    return runInTurn(writes, file, async () => {
      await rm(file, { force: true });
    });
  }

  async list(): Promise<string[]> {
    try {
      const entries = await readdir(this.baseDir);
      return entries
        .filter((name) => name.endsWith(".json"))
        .map((name) => name.slice(0, -".json".length));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }
}

/**
 * Resolve where Vestra stores its documents.
 * `VESTRA_DATA_DIR` wins; otherwise `<cwd>/.vestra`.
 * Nova overrides this with the OS app-data directory.
 */
export function resolveDataDir(explicit?: string): string {
  const fromEnv = explicit ?? process.env.VESTRA_DATA_DIR;
  if (fromEnv && fromEnv.trim().length > 0) return path.resolve(fromEnv);
  return path.resolve(process.cwd(), ".vestra");
}

let defaultDriver: NodeDriver | null = null;

/** Process-wide driver, so callers share one instance. */
export function getNodeDriver(): NodeDriver {
  defaultDriver ??= new NodeDriver(resolveDataDir());
  return defaultDriver;
}
