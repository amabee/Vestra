import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { PassThrough } from "node:stream";
import { createWriteStream } from "node:fs";
import { mkdir, realpath, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { ZipFile } from "yazl";
import { z } from "zod";
import { OFFLINE_MANGA_SOURCE } from "../shared/offline-downloads";
import { offlineDownloads } from "./offline-downloads";
import type { MangaService } from "./manga-service";
import { getDriver, resolveDataDir } from "./services";

export const chapterDownloadRequest = z.object({
  provider: z.string().min(1).max(120),
  book: z.string().min(1).max(4096),
  chapter: z.string().min(1).max(4096),
  title: z.string().trim().min(1).max(500),
});
const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};
const maxChapterBytes = 512 * 1024 * 1024;
let downloading = false;

export async function downloadMangaChapter(
  service: MangaService,
  { provider, book, chapter, title }: z.infer<typeof chapterDownloadRequest>,
) {
  if (provider === OFFLINE_MANGA_SOURCE)
    throw Error("This chapter is already offline.");
  if (downloading)
    throw Error("Wait for the current chapter download to finish.");
  downloading = true;
  try {
    const library = offlineDownloads(getDriver());
    const bookHash = createHash("sha256")
      .update(JSON.stringify(["manga", provider, book]))
      .digest("hex");
    const chapterHash = createHash("sha256")
      .update(JSON.stringify([bookHash, chapter]))
      .digest("hex");
    const id = "download-" + chapterHash;
    if (await library.file(id, "manga").catch(() => null)) return;

    const chapters = await service.chapters(provider, book);
    const selected = chapters.find((entry) => entry.id === chapter);
    if (!selected)
      throw Error("This chapter is no longer available from the source.");
    const pages = await service.pages(provider, book, chapter);
    if (!pages.length)
      throw Error("The source returned no pages for this chapter.");

    const directory = join(resolveDataDir(), "downloads");
    await mkdir(directory, { recursive: true });
    const root = await realpath(directory);
    const file = join(root, chapterHash + ".cbz");
    const temporary = file + "." + randomUUID() + ".part";
    const zip = new ZipFile();
    const output = zip.outputStream as PassThrough;
    zip.on("error", (error: Error) => output.destroy(error));
    const done = pipeline(
      output,
      createWriteStream(temporary, { flags: "wx" }),
    );
    // Observe disk errors while a page request is in flight.
    void done.catch(() => undefined);
    try {
      let total = 0;
      for (const [index, page] of pages.entries()) {
        if (output.destroyed) await done;
        const image = await service.image(page.handle);
        const comma = image.indexOf(",");
        const extension =
          imageExtensions[image.slice(5, comma).replace(/;base64$/, "")];
        if (!extension)
          throw Error("The source returned an unsupported page image.");
        const bytes = Buffer.from(image.slice(comma + 1), "base64");
        total += bytes.length;
        if (total > maxChapterBytes)
          throw Error("The chapter exceeds the 512 MiB download limit.");
        const name = String(index + 1).padStart(4, "0") + "." + extension;
        zip.addBuffer(bytes, name, { compress: false });
        if (output.writableNeedDrain)
          await Promise.race([once(output, "drain"), done]);
      }
      zip.end();
      await done;
      await rename(temporary, file);
      try {
        await library.addManga(bookHash, title, root, file, id, {
          name: selected.title || "Chapter " + selected.chapter,
          number: selected.chapter,
          index: selected.index,
        });
      } catch (error) {
        await rm(file, { force: true });
        throw error;
      }
    } finally {
      output.destroy();
      await done.catch(() => undefined);
      await rm(temporary, { force: true });
    }
  } finally {
    downloading = false;
  }
}
