import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { safeStorage } from "electron";
import { z } from "zod";
import { safeFetch, safeFetchBytes } from "./safe-fetch";
import { resolveDataDir } from "./services";

export const lstSearchId = "vestra-lst";
const lstOrigin = "https://lst.gg";
const tokenSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._~-]{16,256}$/);
const file = () => join(resolveDataDir(), "lst-token.enc");
const canEncrypt = () =>
  safeStorage.isEncryptionAvailable() &&
  (process.platform !== "linux" ||
    safeStorage.getSelectedStorageBackend() !== "basic_text");
const acgFile = /^https:\/\/acg\.rip\/t\/[1-9]\d{0,9}\.torrent$/;
const lstLink =
  /^https:\/\/lst\.gg\/torrent\/download\/[1-9]\d{0,15}\.[a-zA-Z0-9_-]{12,128}$/;
const reference = /^vestra-lst:[a-f0-9-]{36}$/;
const results = new Map<string, { url: string; expires: number }>();
let writing = false;

async function loadToken() {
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

export async function lstStatus() {
  const encryptionAvailable = canEncrypt();
  try {
    return {
      configured: Boolean(await loadToken()),
      encryptionAvailable,
      loadError: false,
    };
  } catch {
    return { configured: false, encryptionAvailable, loadError: true };
  }
}

export async function saveLstToken(input: unknown) {
  if (writing) throw Error("An LST connection update is in progress.");
  const token = input === null ? null : tokenSchema.safeParse(input);
  if (token && !token.success) throw Error("Enter your LST API key.");
  writing = true;
  try {
    if (!token) {
      await rm(file(), { force: true });
    } else {
      if (!canEncrypt())
        throw Error("Secure credential storage is unavailable.");
      await lstRequest("/api/user", token.data);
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
    return await lstStatus();
  } finally {
    results.clear();
    writing = false;
  }
}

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
  if (writing) throw Error("Wait for the LST connection update to finish.");
  const token = await loadToken();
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
  if (token !== (await loadToken()) || writing)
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
  if (!url || (saved && (writing || saved.expires <= Date.now())))
    throw Error("This LST result expired. Search again.");
  try {
    const bytes = await safeFetchBytes({ url, maxBytes: 2 * 1024 * 1024 });
    if (bytes[0] !== 100 || bytes.at(-1) !== 101)
      throw Error("Invalid torrent.");
    if (saved && (writing || results.get(link) !== saved))
      throw Error("Connection changed.");
    return bytes;
  } catch {
    throw Error(
      source + " could not provide the torrent file. Search again and retry.",
    );
  }
}
