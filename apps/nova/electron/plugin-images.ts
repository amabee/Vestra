import { safeFetchBytes } from "./safe-fetch";

/** Raster-only, bounded memory cache. URLs are resolved from validated panel items in the registry. */
export class PluginImageCache {
  private cache = new Map<string, { value: string; size: number }>();
  private size = 0;
  private pending = 0;
  constructor(private fetchBytes = safeFetchBytes) {}
  async read(url: string): Promise<string> {
    const cached = this.cache.get(url);
    if (cached) {
      this.cache.delete(url);
      this.cache.set(url, cached);
      return cached.value;
    }
    if (this.pending >= 4)
      throw Error("Preview images are busy. Try again shortly.");
    this.pending++;
    try {
      const bytes = await this.fetchBytes({
        url,
        maxBytes: 2 * 1048576,
        timeoutMs: 8000,
        headers: { Accept: "image/webp,image/png,image/jpeg" },
      });
      if (bytes.byteLength > 2 * 1048576)
        throw Error("Preview image is too large.");
      const b = Buffer.from(bytes);
      const type =
        b.length >= 8 &&
        b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
          ? "png"
          : b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255
            ? "jpeg"
            : b.length >= 12 &&
                b.toString("ascii", 0, 4) === "RIFF" &&
                b.toString("ascii", 8, 12) === "WEBP"
              ? "webp"
              : null;
      if (!type)
        throw Error("Preview response is not a supported raster image.");
      const value = `data:image/${type};base64,${b.toString("base64")}`;
      this.size -= this.cache.get(url)?.size ?? 0;
      this.cache.set(url, { value, size: value.length });
      this.size += value.length;
      while (this.cache.size > 32 || this.size > 16 * 1048576) {
        const key = this.cache.keys().next().value!;
        this.size -= this.cache.get(key)!.size;
        this.cache.delete(key);
      }
      return value;
    } finally {
      this.pending--;
    }
  }
}
