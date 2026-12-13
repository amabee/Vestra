import { createHash, randomUUID } from "node:crypto";
import type { StreamResult } from "@vestra/extension-host";
import { z } from "zod";
import {
  automaticVariant,
  AUTO_HEIGHT,
  RECOVERY_HEIGHT,
} from "./mpv/stream-policy";

const remoteSchema = z.object({
  url: z
    .string()
    .url()
    .max(4096)
    .refine(
      (v) =>
        new URL(v).protocol === "https:" &&
        !new URL(v).username &&
        !new URL(v).password,
    ),
  headers: z
    .record(
      z.string().regex(/^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/),
      z
        .string()
        .max(4096)
        .refine((v) => !/[\r\n\0]/.test(v)),
    )
    .refine((v) => Object.keys(v).length <= 32),
  subtitles: z
    .array(
      z.object({
        url: z
          .string()
          .url()
          .max(4096)
          .refine(
            (v) =>
              new URL(v).protocol === "https:" &&
              !new URL(v).username &&
              !new URL(v).password,
          ),
        language: z.string().max(100),
        title: z.string().max(200).optional(),
        isDefault: z.boolean().optional(),
      }),
    )
    .max(50),
});
export type RemotePlayback = z.infer<typeof remoteSchema>;
export interface RemoteVariant {
  key: string;
  server?: string;
  container?: "hls" | "mp4" | "mkv";
  label: string;
  playback: RemotePlayback;
}
export interface RemoteQuality {
  locator: string;
  label: string;
}
export function streamVariants(
  results: readonly StreamResult[],
): RemoteVariant[] {
  const variants: RemoteVariant[] = [];
  const occurrences = new Map<string, number>();
  for (const result of results)
    for (const video of result.videoSources) {
      const base = JSON.stringify([result.server, video.quality, video.type]);
      const occurrence = occurrences.get(base) ?? 0;
      occurrences.set(base, occurrence + 1);
      if (variants.length < 50)
        variants.push({
          server: result.server,
          container: video.type,
          key: createHash("sha256")
            .update(
              JSON.stringify([
                result.server,
                video.quality,
                video.type,
                occurrence,
              ]),
            )
            .digest("hex"),
          label: `${video.quality} · ${result.server} · ${video.type.toUpperCase()}`,
          playback: {
            url: video.url,
            headers: { ...result.headers, ...video.headers },
            subtitles: video.subtitles ?? [],
          },
        });
    }
  return variants;
}
type Entry = {
  resolve: () => Promise<RemoteVariant[]>;
  selected?: string;
  recover?: (excluded: string[]) => Promise<RemoteVariant[]>;
  refreshOnFailure?: boolean;
  validate?: () => void;
  choices: Map<string, string>;
};
const entries = new Map<string, Entry>();
const qualityEntries = new Map<string, Entry>();
function register(entry: Entry): string {
  const locator = `vestra-stream://${randomUUID()}`;
  const pool = entry.selected ? qualityEntries : entries;
  if (pool.size >= 2000) pool.delete(pool.keys().next().value!);
  pool.set(locator, entry);
  return locator;
}
const variantSchema = z.object({
  key: z.string().min(1).max(512),
  server: z.string().min(1).max(240).optional(),
  container: z.enum(["hls", "mp4", "mkv"]).optional(),
  label: z.string().min(1).max(240),
  playback: remoteSchema,
});
/**
 * Resolved variants per source resolver. Kept briefly so a background warm-up
 * and the real Quality list or playback share one
 * request. Only successful results are kept; a failure is retried next time.
 */
const VARIANT_CACHE_MS = 3 * 60_000;
const variantCache = new WeakMap<
  () => Promise<RemoteVariant[]>,
  { at: number; pending: Promise<RemoteVariant[]> }
>();

async function loadVariants(entry: Entry): Promise<RemoteVariant[]> {
  const rows = z
    .array(variantSchema)
    .min(1)
    .max(50)
    .parse(await entry.resolve());
  if (new Set(rows.map((row) => row.key)).size !== rows.length)
    throw new Error("Stream rendition identifiers must be unique.");
  return rows;
}

async function variants(entry: Entry): Promise<RemoteVariant[]> {
  entry.validate?.();
  const cached = variantCache.get(entry.resolve);
  if (cached && Date.now() - cached.at < VARIANT_CACHE_MS) {
    const rows = await cached.pending;
    entry.validate?.();
    return rows;
  }
  const pending = loadVariants(entry);
  const record = { at: Date.now(), pending };
  variantCache.set(entry.resolve, record);
  pending.catch(() => {
    if (variantCache.get(entry.resolve) === record)
      variantCache.delete(entry.resolve);
  });
  const rows = await pending;
  entry.validate?.();
  return rows;
}
/** Renderer receives an opaque handle; guest URLs stay in main. */
export function registerRemotePlayback(input: RemotePlayback): string {
  const playback = remoteSchema.parse(input);
  return register({
    resolve: async () => [{ key: "default", label: "Auto", playback }],
    choices: new Map(),
  });
}
export function registerDeferredPlayback(
  resolve: () => Promise<RemotePlayback>,
): string {
  return registerDeferredVariants(async () => [
    { key: "default", label: "Auto", playback: await resolve() },
  ]);
}
export function registerDeferredVariants(
  resolve: () => Promise<RemoteVariant[]>,
  validate?: () => void,
  recover?: (excluded: string[]) => Promise<RemoteVariant[]>,
  refreshOnFailure = false,
): string {
  return register({
    resolve,
    validate,
    recover,
    refreshOnFailure,
    choices: new Map(),
  });
}
export async function remoteQualities(
  locator: string,
): Promise<RemoteQuality[]> {
  const entry = entries.get(locator) ?? qualityEntries.get(locator);
  if (!entry) throw new Error("Stream expired. Resolve this episode again.");
  const rows = await variants(entry);
  return rows.map((row) => {
    let selected = entry.choices.get(row.key);
    if (!selected || !qualityEntries.has(selected)) {
      selected = register({
        resolve: entry.resolve,
        validate: entry.validate,
        recover: entry.recover,
        choices: entry.choices,
        selected: row.key,
      });
      entry.choices.set(row.key, selected);
    }
    return { locator: selected, label: row.label };
  });
}
export async function resolveRemotePlayback(
  locator: string,
  recovery = false,
): Promise<RemotePlayback> {
  const entry = entries.get(locator) ?? qualityEntries.get(locator);
  if (!entry) throw new Error("Stream expired. Resolve this episode again.");
  const rows = await variants(entry);
  const selected = entry.selected
    ? rows.find((row) => row.key === entry.selected)
    : automaticVariant(rows, recovery ? RECOVERY_HEIGHT : AUTO_HEIGHT);
  if (!selected)
    throw new Error(
      "The selected stream quality is no longer available. Choose another quality.",
    );
  return selected.playback;
}

export interface PlaybackRecovery {
  playback: RemotePlayback;
  lowerQuality: boolean;
  retry?: () => Promise<PlaybackRecovery>;
}

/** Per-playback mirror history, never shared with another episode/session. */
export function createRemoteRecovery(
  locator: string,
  initial: RemotePlayback,
): () => Promise<PlaybackRecovery> {
  const entry = entries.get(locator) ?? qualityEntries.get(locator);
  if (!entry || entry.selected)
    throw Error("Automatic mirror recovery is unavailable for this choice.");
  const usedServers = new Set<string>();
  const initialRows = variantCache.get(entry.resolve)?.pending;
  let currentRows: RemoteVariant[] | undefined;
  let currentServer: string | undefined;
  let current = initial;
  let attempts = 0;
  let refreshed = false;
  const next = async (): Promise<PlaybackRecovery> => {
    entry.validate?.();
    const rows = currentRows ?? (await initialRows) ?? (await variants(entry));
    currentRows = rows;
    entry.validate?.();
    if (!currentServer)
      currentServer = ((await initialRows) ?? rows).find(
        (row) => row.playback.url === initial.url,
      )?.server;
    const previous =
      rows.find((row) => row.playback.url === current.url) ??
      rows.find((row) => row.server === currentServer);
    // Single-provider sources may issue a new signed URL on the same server.
    // Refresh once before mirror exclusion or quality fallback, preserving the
    // current rendition where possible. Never loop on an unchanged URL.
    if (entry.refreshOnFailure && !refreshed) {
      refreshed = true;
      variantCache.delete(entry.resolve);
      try {
        const fresh = await loadVariants(entry);
        entry.validate?.();
        const changed = fresh.filter(
          (row) => !rows.some((old) => old.playback.url === row.playback.url),
        );
        const replacement =
          changed.find((row) => row.key === previous?.key) ??
          automaticVariant(changed);
        if (replacement) {
          variantCache.set(entry.resolve, {
            at: Date.now(),
            pending: Promise.resolve(fresh),
          });
          currentRows = fresh;
          currentServer = replacement.server;
          current = replacement.playback;
          const oldHeight = Number(
            /\b(\d{3,4})p\b/i.exec(previous?.label ?? "")?.[1],
          );
          const newHeight = Number(
            /\b(\d{3,4})p\b/i.exec(replacement.label)?.[1],
          );
          return {
            playback: current,
            lowerQuality: newHeight > 0 && oldHeight > newHeight,
            retry: next,
          };
        }
      } catch {
        entry.validate?.();
      }
    }
    if (currentServer) usedServers.add(currentServer);
    if (usedServers.size && attempts++ < 3) {
      let alternatives = rows.filter(
        (row) =>
          row.server &&
          !usedServers.has(row.server) &&
          row.playback.url !== current.url,
      );
      if (!alternatives.length && entry.recover) {
        try {
          alternatives = z
            .array(variantSchema)
            .min(1)
            .max(50)
            .parse(await entry.recover([...usedServers]));
          entry.validate?.();
          alternatives = alternatives.filter(
            (row) =>
              row.server &&
              !usedServers.has(row.server) &&
              row.playback.url !== current.url,
          );
        } catch {
          entry.validate?.();
          alternatives = [];
        }
      }
      if (alternatives.length) {
        const chosen = automaticVariant(alternatives);
        usedServers.add(chosen.server!);
        currentRows = alternatives;
        currentServer = chosen.server;
        current = chosen.playback;
        return { playback: current, lowerQuality: false, retry: next };
      }
    }
    // No more mirrors: one final lighter rendition on the current server.
    const sameServer = rows.filter(
      (row) => !previous?.server || row.server === previous.server,
    );
    const currentHeight = Number(
      /\b(\d{3,4})p\b/i.exec(previous?.label ?? "")?.[1],
    );
    const lighter = sameServer.filter((row) => {
      const height = Number(/\b(\d{3,4})p\b/i.exec(row.label)?.[1]);
      return height > 0 && height < currentHeight;
    });
    const selected = automaticVariant(
      lighter.length ? lighter : sameServer,
      RECOVERY_HEIGHT,
    );
    if (!selected) throw Error("No recovery stream is available.");
    return { playback: selected.playback, lowerQuality: true };
  };
  return next;
}

export function isAutomaticStream(locator: string): boolean {
  const entry = entries.get(locator) ?? qualityEntries.get(locator);
  return Boolean(entry && !entry.selected);
}

/** A playback failure must not pin a stale signed URL across explicit retries. */
export function invalidateRemotePlayback(locator: string): void {
  const entry = entries.get(locator) ?? qualityEntries.get(locator);
  if (entry) variantCache.delete(entry.resolve);
}

export function remoteLoadOptions(remote?: RemotePlayback): {
  headers: string[];
  subtitles: string[];
} {
  return {
    headers: Object.entries(remote?.headers ?? {}).map(
      ([key, value]) => `${key}: ${value}`,
    ),
    subtitles: [...(remote?.subtitles ?? [])]
      .sort(
        (a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)),
      )
      .map((s) => s.url),
  };
}

export async function resolveDownloadVariant(locator: string) {
  const entry = entries.get(locator) ?? qualityEntries.get(locator);
  if (!entry)
    throw Error("This episode expired. Reopen the anime and try again.");
  const direct = (await variants(entry)).filter(
    (row) => row.container === "mp4" || row.container === "mkv",
  );
  const selected = entry.selected
    ? direct.find((row) => row.key === entry.selected)
    : direct.length
      ? automaticVariant(direct)
      : undefined;
  if (
    !selected ||
    (selected.container !== "mp4" && selected.container !== "mkv")
  )
    throw Error(
      "This provider does not offer a downloadable MP4 or MKV for the episode.",
    );
  return { playback: selected.playback, extension: selected.container };
}
