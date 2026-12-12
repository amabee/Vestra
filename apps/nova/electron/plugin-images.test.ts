import { describe, it, expect, vi } from "vitest";
import { PluginImageCache } from "./plugin-images";
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
describe("plugin preview image boundary", () => {
  it("uses bounded public HTTPS downloads and caches only supported raster responses", async () => {
    const fetch = vi.fn(async (_input: { url: string }) => png),
      cache = new PluginImageCache(fetch);
    expect(await cache.read("https://example.org/image.png")).toMatch(
      /^data:image\/png;base64,/,
    );
    await cache.read("https://example.org/image.png");
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toMatchObject({
      maxBytes: 2 * 1048576,
      timeoutMs: 8000,
    });
    for (const bytes of [
      new TextEncoder().encode('<svg onload="alert(1)"/>'),
      new Uint8Array(),
      new Uint8Array(2 * 1048576 + 1),
    ])
      await expect(
        new PluginImageCache(async () => bytes).read("https://example.org/bad"),
      ).rejects.toThrow();
  });
  it("limits concurrent downloads and evicts older cached previews", async () => {
    let release!: (bytes: Uint8Array) => void;
    const wait = new Promise<Uint8Array>((resolve) => {
      release = resolve;
    });
    const cache = new PluginImageCache(async () => wait);
    const pending = Array.from({ length: 4 }, (_, i) =>
      cache.read("https://example.org/" + i),
    );
    await expect(cache.read("https://example.org/busy")).rejects.toThrow(
      "busy",
    );
    release(png);
    await Promise.all(pending);
    const fetch = vi.fn(async (_input: { url: string }) => png),
      bounded = new PluginImageCache(fetch);
    for (let i = 0; i < 33; i++) await bounded.read("https://example.org/" + i);
    await bounded.read("https://example.org/32");
    expect(fetch).toHaveBeenCalledTimes(33);
    await bounded.read("https://example.org/0");
    expect(fetch).toHaveBeenCalledTimes(34);
  });
});
