import { extname } from "node:path";
import { buffer } from "node:stream/consumers";
import { open, type Entry, type ZipFile } from "yauzl";
import { MAX_MANGA_IMAGE_BYTES } from "./manga-image-payload";

const imageMime: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};
const order = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function openArchive(path: string) {
  return new Promise<ZipFile>((resolve, reject) => {
    open(
      path,
      { lazyEntries: true, autoClose: false, validateEntrySizes: true },
      (error, zip) => {
        if (error) reject(error);
        else resolve(zip);
      },
    );
  });
}

export async function mangaArchiveEntries(path: string) {
  const zip = await openArchive(path);
  try {
    if (zip.entryCount > 10_000)
      throw Error("This archive contains too many entries.");
    const pages = await new Promise<Entry[]>((resolve, reject) => {
      const entries: Entry[] = [];
      zip.once("error", reject);
      zip.once("end", () => resolve(entries));
      zip.on("entry", (entry: Entry) => {
        if (
          imageMime[extname(entry.fileName).toLowerCase()] &&
          !entry.fileName
            .split("/")
            .some((part) => part.startsWith(".") || part === "__MACOSX")
        ) {
          if (
            entry.generalPurposeBitFlag & 1 ||
            entry.uncompressedSize <= 0 ||
            entry.uncompressedSize > MAX_MANGA_IMAGE_BYTES ||
            entries.length >= 2000
          ) {
            reject(
              Error(
                "This archive contains encrypted pages, oversized pages, or too many pages.",
              ),
            );
            return;
          }
          entries.push(entry);
        }
        zip.readEntry();
      });
      zip.readEntry();
    });
    if (!pages.length)
      throw Error("There are no supported images in this archive.");
    return pages.sort((a, b) => order.compare(a.fileName, b.fileName));
  } finally {
    zip.close();
  }
}

export async function readArchivePage(path: string, entry: Entry) {
  const zip = await openArchive(path);
  try {
    const page = await new Promise<Buffer>((resolve, reject) => {
      zip.once("error", reject);
      zip.openReadStream(entry, (error, stream) => {
        if (error) reject(error);
        else void buffer(stream).then(resolve, reject);
      });
    });
    return {
      mimeType: imageMime[extname(entry.fileName).toLowerCase()],
      data: page.toString("base64"),
    };
  } finally {
    zip.close();
  }
}
