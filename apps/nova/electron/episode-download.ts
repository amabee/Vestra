import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, realpath, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fetch } from "undici";
import { z } from "zod";
import { handleIpc } from "./ipc-security";
import { offlineDownloads } from "./offline-downloads";
import { publicDispatcher } from "./public-network";
import { assertPublicHost } from "./safe-fetch";
import { resolveDownloadVariant } from "./remote-playback";
import { getDriver, resolveDataDir } from "./services";

const maxBytes = 4 * 1024 ** 3;
const request = z.object({
  locator: z.string().regex(/^vestra-stream:\/\/[a-f0-9-]{36}$/),
  title: z.string().trim().min(1).max(300),
  identity: z.string().min(1).max(800),
});
let active = false;

export function registerEpisodeDownload() {
  handleIpc("downloads:episode", async (_event, raw) => {
    const { locator, title, identity } = request.parse(raw);
    if (active) throw Error("Wait for the current episode download to finish.");
    active = true;
    try {
      const library = offlineDownloads(getDriver());
      const hash = createHash("sha256")
        .update("episode:" + identity)
        .digest("hex");
      const existing = await library
        .file("download-" + hash, "video")
        .catch(() => null);
      if (existing) return;
      const { playback, extension } = await resolveDownloadVariant(locator);
      const url = new URL(playback.url);
      if (url.protocol !== "https:" || (url.port && url.port !== "443"))
        throw Error("Downloads require a public HTTPS media URL.");
      await assertPublicHost(url.hostname);
      const safeName = title
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "_")
        .slice(0, 90);
      const directory = join(resolveDataDir(), "downloads");
      await mkdir(directory, { recursive: true });
      const root = await realpath(directory);
      const file = join(
        root,
        safeName + "-" + hash.slice(0, 16) + "." + extension,
      );
      const temporary = file + "." + randomUUID() + ".part";
      const headers = Object.fromEntries(
        Object.entries(playback.headers).filter(([key]) =>
          ["referer", "origin", "user-agent"].includes(key.toLowerCase()),
        ),
      );
      const signal = AbortSignal.timeout(45 * 60 * 1000);
      const response = await fetch(url, {
        dispatcher: publicDispatcher,
        redirect: "error",
        headers,
        signal,
      });
      let bytes = 0;
      let signature = Buffer.alloc(0);
      try {
        const length = Number(response.headers.get("content-length"));
        if (response.status !== 200 || !response.body || length > maxBytes)
          throw Error(
            "The provider did not return a complete supported video.",
          );
        const contentType = response.headers.get("content-type") ?? "";
        if (/^(text\/|application\/(json|xml|x-mpegurl))/i.test(contentType))
          throw Error(
            "The provider returned a page or playlist instead of a video.",
          );
        const body = response.body;
        await pipeline(
          Readable.from(
            (async function* () {
              for await (const chunk of body) {
                bytes += chunk.byteLength;
                if (bytes > maxBytes)
                  throw Error("The video exceeds the 4 GB download limit.");
                if (signature.length < 12) {
                  signature = Buffer.concat([
                    signature,
                    Buffer.from(chunk.subarray(0, 12 - signature.length)),
                  ]);
                  if (
                    signature.length === 12 &&
                    !(extension === "mp4"
                      ? signature.toString("ascii", 4, 8) === "ftyp"
                      : signature.readUInt32BE(0) === 0x1a45dfa3)
                  )
                    throw Error("The provider returned an invalid video file.");
                }
                yield chunk;
              }
            })(),
          ),
          createWriteStream(temporary, { flags: "wx" }),
          { signal },
        );
        if (signature.length < 12 || (length > 0 && bytes !== length))
          throw Error("The episode download was incomplete.");
        await rename(temporary, file);
        try {
          await library.addVideo(hash, title, root, file, bytes);
        } catch (error) {
          await rm(file, { force: true });
          throw error;
        }
      } finally {
        if (!response.body?.locked)
          await response.body?.cancel().catch(() => undefined);
        await rm(temporary, { force: true });
      }
    } finally {
      active = false;
    }
  });
}
