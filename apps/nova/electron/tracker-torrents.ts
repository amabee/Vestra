import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { safeStorage } from "electron";
import { z } from "zod";
import { safeFetch, safeFetchBytes } from "./safe-fetch";
import { resolveDataDir } from "./services";

export const lstSearchId = "vestra-lst";
export const torrentClawId = "vestra-torrentclaw";
const lstOrigin = "https://lst.gg";
export const torrentClawHost = "torrentclaw.com";
const tokenSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._~-]{16,256}$/);
const canEncrypt = () =>
  safeStorage.isEncryptionAvailable() &&
  (process.platform !== "linux" ||
    safeStorage.getSelectedStorageBackend() !== "basic_text");
const acgFile = /^https:\/\/acg\.rip\/t\/[1-9]\d{0,9}\.torrent$/;
const lstLink =
  /^https:\/\/lst\.gg\/torrent\/download\/[1-9]\d{0,15}\.[a-zA-Z0-9_-]{12,128}$/;
const reference = /^vestra-lst:[a-f0-9-]{36}$/;
const results = new Map<string, { url: string; expires: number }>();
function trackerKey(
  name: string,
  filename: string,
  validate: (key: string) => Promise<unknown>,
  invalidate?: () => void,
) {
  const file = () => join(resolveDataDir(), filename);
  let writing = false;
  async function load() {
    let bytes: Buffer;
    try {
      bytes = await readFile(file());
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
    if (!canEncrypt()) throw Error("Secure credential storage is unavailable.");
    return tokenSchema.parse(safeStorage.decryptString(bytes));
  }
  async function status() {
    const encryptionAvailable = canEncrypt();
    try {
      return {
        configured: Boolean(await load()),
        encryptionAvailable,
        loadError: false,
      };
    } catch {
      return { configured: false, encryptionAvailable, loadError: true };
    }
  }
  async function save(input: unknown) {
    if (writing) throw Error("A connection update is in progress.");
    const token = input === null ? null : tokenSchema.safeParse(input);
    if (token && !token.success)
      throw Error("Enter your " + name + " API key.");
    writing = true;
    try {
      if (!token) {
        await rm(file(), { force: true });
      } else {
        if (!canEncrypt())
          throw Error("Secure credential storage is unavailable.");
        await validate(token.data);
        const bytes = safeStorage.encryptString(token.data);
        await mkdir(resolveDataDir(), { recursive: true });
        const temporary = file() + "." + randomUUID() + ".tmp";
        try {
          await writeFile(temporary, bytes, { mode: 0o600 });
          await rename(temporary, file());
        } finally {
          await rm(temporary, { force: true });
        }
      }
      return await status();
    } finally {
      invalidate?.();
      writing = false;
    }
  }
  return { load, status, save, updating: () => writing };
}

const lst = trackerKey(
  "LST",
  "lst-token.enc",
  (key) => lstRequest("/api/user", key),
  () => results.clear(),
);
export const lstStatus = lst.status;
export const saveLstToken = lst.save;

async function lstRequest(path: string, token: string) {
  try {
    const response = await safeFetch({
      url: lstOrigin + path,
      headers: { Accept: "application/json", Authorization: "Bearer " + token },
      maxBytes: 512 * 1024,
    });
    if (response.status === 200) {
      const body: unknown = JSON.parse(response.body);
      if (typeof body === "object" && body !== null) return body;
    }
  } catch {
    // Keep response bodies, credentials and download URLs out of IPC errors.
  }
  throw Error(
    "LST did not accept the request. Check your API key and try again.",
  );
}

const lstResults = z.object({
  data: z
    .array(
      z
        .object({
          attributes: z.object({
            name: z.string().trim().min(1),
            seeders: z.number().int().nonnegative().nullish().catch(null),
            download_link: z.string().optional(),
          }),
        })
        .transform(({ attributes }) => attributes),
    )
    .max(50),
});

export async function searchLstTorrents(query: string) {
  if (lst.updating())
    throw Error("Wait for the LST connection update to finish.");
  const token = await lst.load();
  if (!token) throw Error("Connect your LST account in Settings → Torrents.");
  const params = new URLSearchParams({
    name: query,
    sortField: "seeders",
    sortDirection: "desc",
    perPage: "25",
  });
  const parsed = lstResults.safeParse(
    await lstRequest("/api/torrents/filter?" + params, token),
  );
  if (!parsed.success)
    throw Error("LST returned an unexpected search response.");
  if (token !== (await lst.load()) || lst.updating())
    throw Error("Your LST connection changed. Search again.");
  const now = Date.now();
  for (const [id, item] of results) {
    if (item.expires <= now || results.size > 175) results.delete(id);
  }
  return parsed.data.data.flatMap(({ name, seeders, download_link: url }) => {
    if (!url || !lstLink.test(url)) return [];
    const link = "vestra-lst:" + randomUUID();
    results.set(link, { url, expires: now + 15 * 60 * 1000 });
    return [{ name: name.slice(0, 300), link, seeds: seeders ?? null }];
  });
}

export function isTrackerTorrent(link: string) {
  return acgFile.test(link) || reference.test(link);
}

export async function fetchTrackerTorrent(link: string) {
  const source = acgFile.test(link) ? "ACG.RIP" : "LST";
  const saved = results.get(link);
  const url = source === "ACG.RIP" ? link : saved?.url;
  if (!url || (saved && (lst.updating() || saved.expires <= Date.now())))
    throw Error("This LST result expired. Search again.");
  try {
    const bytes = await safeFetchBytes({ url, maxBytes: 2 * 1024 * 1024 });
    if (bytes[0] !== 100 || bytes.at(-1) !== 101)
      throw Error("Invalid torrent.");
    if (saved && (lst.updating() || results.get(link) !== saved))
      throw Error("Connection changed.");
    return bytes;
  } catch {
    throw Error(
      source + " could not provide the torrent file. Search again and retry.",
    );
  }
}

const clawResponse = z.object({
  results: z
    .array(
      z
        .object({
          title: z.string().trim().min(1),
          torrents: z
            .array(
              z
                .object({
                  infoHash: z.string().regex(/^[a-f0-9]{40}$/i),
                  quality: z.string().max(40).optional().catch(undefined),
                  seeders: z
                    .number()
                    .int()
                    .nonnegative()
                    .nullable()
                    .catch(null),
                  season: z.number().int().nonnegative().nullish().catch(null),
                  episode: z.number().int().positive().nullish().catch(null),
                })
                .nullable()
                .catch(null),
            )
            .nullish()
            .catch([]),
        })
        .nullable()
        .catch(null),
    )
    .max(50),
});

async function torrentClawRequest(query: string, key: string, limit: number) {
  const params = new URLSearchParams({
    q: query,
    genre: "Animation",
    limit: String(limit),
  });
  const response = await safeFetch({
    url: "https://" + torrentClawHost + "/api/v1/search?" + params,
    headers: { Accept: "application/json", Authorization: "Bearer " + key },
    maxBytes: 512 * 1024,
  }).catch(() => {
    throw Error("Could not reach TorrentClaw. Try again.");
  });
  if (response.status === 401 || response.status === 403)
    throw Error(
      "TorrentClaw rejected your API key. Check it in Settings → Torrents.",
    );
  if (response.status === 429)
    throw Error(
      "Your TorrentClaw API key hit its request limit. Try again later.",
    );
  if (response.status !== 200)
    throw Error("TorrentClaw search is unavailable. Try again later.");
  try {
    return clawResponse.parse(JSON.parse(response.body));
  } catch {
    throw Error("TorrentClaw returned an unexpected search response.");
  }
}

const claw = trackerKey("TorrentClaw", "torrentclaw-token.enc", (key) =>
  torrentClawRequest("Big Buck Bunny", key, 1),
);
export const torrentClawStatus = claw.status;
export const saveTorrentClawKey = claw.save;

export async function searchTorrentClaw(query: string) {
  if (claw.updating())
    throw Error("Wait for the TorrentClaw connection update to finish.");
  const key = await claw.load();
  if (!key)
    throw Error(
      "Connect TorrentClaw in Settings → Torrents with your own free API key.",
    );
  const { results } = await torrentClawRequest(query, key, 10);
  if (key !== (await claw.load()) || claw.updating())
    throw Error("Your TorrentClaw connection changed. Search again.");
  const rows = new Map<
    string,
    { link: string; name: string; seeds: number | null }
  >();
  for (const result of results) {
    if (!result) continue;
    for (const row of result.torrents ?? []) {
      if (!row) continue;
      const hash = row.infoHash.toUpperCase();
      if (rows.has(hash)) continue;
      const episode =
        row.season != null && row.episode != null
          ? "S" +
            String(row.season).padStart(2, "0") +
            "E" +
            String(row.episode).padStart(2, "0")
          : "";
      rows.set(hash, {
        link: "magnet:?xt=urn:btih:" + hash,
        name: [result.title.slice(0, 240), episode, row.quality?.trim()]
          .filter(Boolean)
          .join(" ")
          .slice(0, 300),
        seeds: row.seeders,
      });
      if (rows.size === 50) return [...rows.values()];
    }
  }
  return [...rows.values()];
}
