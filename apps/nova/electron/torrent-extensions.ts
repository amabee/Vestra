import { listInstalled } from "@vestra/extension-host/store";
import { z } from "zod";
import { callExtension, listLoadedExtensions } from "./extensions";
import { getDriver } from "./services";
import {
  searchTorrentClaw,
  torrentClawHost,
  torrentClawId,
} from "./tracker-torrents";

const row = z.object({
  name: z.string().trim().min(1).max(300),
  link: z.string().max(4096),
  seeds: z.number().int().nonnegative().nullable(),
});

export async function installedTorrentSources() {
  const records = await listInstalled(getDriver());
  const active = new Set(listLoadedExtensions());
  return records.filter(
    (record) =>
      record.enabled !== false &&
      record.manifest.role === "torrent-source" &&
      active.has(record.id),
  );
}

export async function searchTorrentExtension(id: string, query: string) {
  const record = (await installedTorrentSources()).find(
    (entry) => entry.id === id,
  );
  if (!record)
    throw Error("This torrent extension is disabled or unavailable.");
  const usesTorrentClaw = record.id === torrentClawId;
  if (
    usesTorrentClaw &&
    (!record.grant.granted.includes("network") ||
      !record.grant.allowedHosts.includes(torrentClawHost))
  )
    throw Error(
      "Allow access to torrentclaw.com in the extension permissions.",
    );
  const result = usesTorrentClaw
    ? await searchTorrentClaw(query)
    : await callExtension(record.id, "searchTorrents", [query]);
  const current = (await installedTorrentSources()).find(
    (entry) => entry.id === id,
  );
  if (!current || current.integrity !== record.integrity)
    throw Error("This torrent extension changed during the search. Try again.");
  if (!Array.isArray(result) || result.length > 50)
    throw Error("The torrent extension returned an invalid result list.");
  return result.flatMap((value) => {
    const parsed = row.safeParse(value);
    if (!parsed.success) return [];
    const { link } = parsed.data;
    // Never hand arbitrary extension URLs to qBittorrent's server-side fetcher.
    const hash =
      /^magnet:\?xt=urn:btih:([0-9a-f]{40}|[a-z2-7]{32})(?:&|$)/i.exec(link);
    if (hash)
      return [{ ...parsed.data, link: "magnet:?xt=urn:btih:" + hash[1] }];
    if (
      record.id === "vestra-acg-rip-torrents" &&
      record.grant.granted.includes("network") &&
      record.grant.allowedHosts.includes("acg.rip") &&
      /^https:\/\/acg\.rip\/t\/[1-9]\d{0,9}\.torrent$/.test(link)
    )
      return [parsed.data];
    const archive =
      /^https:\/\/archive\.org\/download\/([a-z0-9][a-z0-9._-]{0,99})\/\1_archive\.torrent$/i.exec(
        link,
      );
    return archive &&
      !archive[1]?.includes("..") &&
      record.grant.granted.includes("network") &&
      record.grant.allowedHosts.includes("archive.org")
      ? [parsed.data]
      : [];
  });
}
