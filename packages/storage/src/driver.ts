import type { z } from "zod";

/**
 * Storage driver contract.
 *
 * Atlas and Nova use the filesystem driver; tests and SSR fallbacks use the
 * in-memory one. Pulse will add its own driver later without touching callers.
 */
export interface StorageDriver {
  read(key: string): Promise<unknown | null>;
  write(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
  list(): Promise<string[]>;
  /**
   * Run a whole read-change-write as one step for this key. Drivers that can
   * have several instances over the same data provide their own; otherwise the
   * queue belongs to the driver instance.
   */
  exclusive?<T>(key: string, task: () => Promise<T>): Promise<T>;
  /** Keep a copy of a damaged document before it is replaced. */
  preserve?(key: string): Promise<void>;
}

/** Run tasks for one key in turn. A failed task never blocks the next one. */
export function runInTurn<T>(
  queue: Map<string, Promise<unknown>>,
  key: string,
  task: () => Promise<T>,
): Promise<T> {
  const result = (queue.get(key) ?? Promise.resolve()).then(task, task);
  const settled = result.catch(() => undefined);
  queue.set(key, settled);
  void settled.then(() => {
    if (queue.get(key) === settled) queue.delete(key);
  });
  return result;
}

const queues = new WeakMap<StorageDriver, Map<string, Promise<unknown>>>();

function exclusively<T>(
  driver: StorageDriver,
  key: string,
  task: () => Promise<T>,
): Promise<T> {
  if (driver.exclusive) return driver.exclusive(key, task);
  let queue = queues.get(driver);
  if (!queue) queues.set(driver, (queue = new Map()));
  return runInTurn(queue, key, task);
}

/**
 * Storage keys become filenames, so they are restricted to a safe charset.
 * This is the guard against path traversal (`../../etc/passwd`).
 */
const SAFE_KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function assertSafeKey(key: string): void {
  if (!SAFE_KEY.test(key)) {
    throw new Error(
      `Invalid storage key "${key}". Keys must be lowercase alphanumeric with dashes.`,
    );
  }
}

/** In-memory driver — no persistence. Used for tests and as an SSR fallback. */
export class MemoryDriver implements StorageDriver {
  private store = new Map<string, string>();

  async read(key: string): Promise<unknown | null> {
    assertSafeKey(key);
    const raw = this.store.get(key);
    return raw === undefined ? null : (JSON.parse(raw) as unknown);
  }

  async write(key: string, value: unknown): Promise<void> {
    assertSafeKey(key);
    this.store.set(key, JSON.stringify(value));
  }

  async remove(key: string): Promise<void> {
    assertSafeKey(key);
    this.store.delete(key);
  }

  async list(): Promise<string[]> {
    return [...this.store.keys()];
  }
}

/** Remove the list items or keyed entries that the given issues point at. */
function dropInvalid(
  value: unknown,
  issues: readonly z.core.$ZodIssue[],
  wholeEntry: boolean,
): boolean {
  const targets = new Map<string, PropertyKey[]>();
  for (const { path } of issues) {
    const deepest = path.findLastIndex((part) => typeof part === "number");
    const target = path.slice(0, wholeEntry || deepest < 0 ? 2 : deepest + 1);
    // The document itself is wrong, rather than something inside it.
    if (target.length < 2) return false;
    targets.set(JSON.stringify(target), target);
  }

  // Later list items first, so removing one does not move the next.
  const ordered = [...targets.values()].sort(
    (a, b) => Number(b.at(-1)) - Number(a.at(-1)) || 0,
  );
  for (const target of ordered) {
    let parent = value;
    for (const part of target.slice(0, -1))
      parent = (parent as Record<PropertyKey, unknown> | undefined)?.[part];
    const last = target.at(-1)!;
    if (Array.isArray(parent)) parent.splice(Number(last), 1);
    else if (parent && typeof parent === "object")
      delete (parent as Record<PropertyKey, unknown>)[last];
  }
  return true;
}

/**
 * Keep everything in a document that is still valid.
 *
 * One bad entry must not cost the rest of the list. The smallest list item is
 * dropped first, then the whole entry if that was not enough.
 */
function recoverDocument<T>(
  raw: unknown,
  schema: z.ZodType<T>,
  fallback: T,
): { value: T; damaged: boolean } {
  const first = schema.safeParse(raw);
  if (first.success) return { value: first.data, damaged: false };

  const copy = structuredClone(raw);
  let issues = first.error.issues;
  for (const wholeEntry of [false, true]) {
    if (!dropInvalid(copy, issues, wholeEntry)) break;
    const next = schema.safeParse(copy);
    if (next.success) return { value: next.data, damaged: true };
    issues = next.error.issues;
  }
  return { value: structuredClone(fallback), damaged: true };
}

/**
 * Read a document and validate it.
 *
 * A missing document gives the fallback, and a damaged one gives whatever is
 * still valid in it. A document that could not be read at all throws: treating
 * that as empty is how a list gets replaced by nothing.
 */
export async function readDocument<T>(
  driver: StorageDriver,
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
): Promise<T> {
  const raw = await driver.read(key);
  // Callers may change what they get, so the shared fallback is never handed out.
  if (raw === null) return structuredClone(fallback);
  return recoverDocument(raw, schema, fallback).value;
}

/**
 * Change a document without losing anyone else's change.
 *
 * Reading, changing and writing happen as one step per key, so two callers can
 * never both start from the same old copy. Return null to leave it as it is.
 * If the stored document is damaged, a copy is kept before it is replaced; if
 * that copy cannot be made, nothing is written.
 */
export function editDocument<T>(
  driver: StorageDriver,
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
  change: (current: T) => T | null | Promise<T | null>,
): Promise<T> {
  return exclusively(driver, key, async () => {
    const raw = await driver.read(key);
    const { value, damaged } =
      raw === null
        ? { value: structuredClone(fallback), damaged: false }
        : recoverDocument(raw, schema, fallback);
    const next = await change(value);
    if (next === null) return value;
    if (damaged) await driver.preserve?.(key);
    return writeDocument(driver, key, schema, next);
  });
}

export async function writeDocument<T>(
  driver: StorageDriver,
  key: string,
  schema: z.ZodType<T>,
  value: T,
): Promise<T> {
  // Validate on the way out so corrupt state never reaches disk.
  const parsed = schema.parse(value);
  await driver.write(key, parsed);
  return parsed;
}
