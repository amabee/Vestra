import { z } from "zod";
import { safeFetch } from "./safe-fetch";

export const archiveTorrentSearchId = "vestra-archive";
const identifier = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;
const responseSchema = z.object({
  response: z.object({
    docs: z
      .array(z.object({ identifier: z.string(), title: z.string() }))
      .max(30),
  }),
});

export async function searchArchiveTorrents(query: string) {
  const title = query.replace(/["\\]/g, " ").trim();
  if (!title) return [];
  const url = new URL("https://archive.org/advancedsearch.php");
  url.search = new URLSearchParams({
    q:
      'collection:feature_films AND format:"Archive BitTorrent" AND title:"' +
      title +
      '"',
    rows: "30",
    output: "json",
  }).toString();
  url.searchParams.append("fl[]", "identifier");
  url.searchParams.append("fl[]", "title");
  const response = await safeFetch({
    url: url.href,
    maxBytes: 128 * 1024,
    timeoutMs: 10000,
  });
  if (response.status !== 200)
    throw Error(
      "Internet Archive search returned HTTP " + response.status + ".",
    );
  const { docs } = responseSchema.parse(JSON.parse(response.body)).response;
  return docs
    .filter(
      (row) =>
        identifier.test(row.identifier) && !row.identifier.includes(".."),
    )
    .map(({ identifier: id, title }) => ({
      name: title.slice(0, 300),
      link:
        "https://archive.org/download/" + id + "/" + id + "_archive.torrent",
      seeds: null,
    }));
}
