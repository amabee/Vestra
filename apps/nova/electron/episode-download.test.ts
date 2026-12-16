import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  bind: vi.fn(),
  fetch: vi.fn(),
  state: { root: "" },
}));
vi.mock("./ipc-security", () => ({ handleIpc: mocks.bind }));
vi.mock("./safe-fetch", () => ({ assertPublicHost: vi.fn() }));
vi.mock("undici", async (importOriginal) => ({
  ...(await importOriginal<typeof import("undici")>()),
  fetch: mocks.fetch,
}));
vi.mock("./services", async () => {
  const { NodeDriver } = await import("@vestra/storage");
  let driver: InstanceType<typeof NodeDriver> | undefined;
  return {
    getDriver: () => (driver ??= new NodeDriver(mocks.state.root)),
    resolveDataDir: () => mocks.state.root,
  };
});

import { registerEpisodeDownload } from "./episode-download";
import { offlineDownloads, OfflineDownloads } from "./offline-downloads";
import { NodeDriver } from "@vestra/storage";
import { registerDeferredVariants, streamVariants } from "./remote-playback";
import { getDriver } from "./services";

it("saves a direct episode once, retries incomplete downloads, and reopens the disk index", async () => {
  mocks.state.root = await mkdtemp(join(tmpdir(), "vestra-download-"));
  try {
    registerEpisodeDownload();
    const invoke = mocks.bind.mock.calls[0]![1] as (
      event: null,
      input: unknown,
    ) => Promise<void>;
    mocks.fetch
      .mockResolvedValueOnce(
        new Response(Buffer.from("000000186674797069736f6d", "hex")),
      )
      .mockResolvedValueOnce(
        new Response(Buffer.from("000000186674797069736f6d", "hex"), {
          headers: { "content-length": "99" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(Buffer.from("000000186674797069736f6d", "hex")),
      );
    const download = (path: string, type: "hls" | "mp4") =>
      invoke(null, {
        locator: registerDeferredVariants(async () =>
          streamVariants([
            {
              server: "Fixture",
              headers: { Cookie: "fixture", Referer: "https://example.test/" },
              videoSources: [
                { url: "https://example.test/" + path, type, quality: "720p" },
              ],
            },
          ]),
        ),
        title: "Fixture S01E01",
        identity: path,
      });
    await download("success", "mp4");
    await download("success", "mp4");
    await expect(download("failure", "mp4")).rejects.toThrow(
      "download was incomplete",
    );
    expect(await readdir(join(mocks.state.root, "downloads"))).toHaveLength(1);
    await download("failure", "mp4");
    await expect(download("playlist", "hls")).rejects.toThrow(
      "downloadable MP4 or MKV",
    );
    expect(mocks.fetch).toHaveBeenCalledTimes(3);
    expect(mocks.fetch.mock.calls[0]?.[1]).toMatchObject({
      redirect: "error",
      headers: { Referer: "https://example.test/" },
    });
    expect(mocks.fetch.mock.calls[0]?.[1].headers).not.toHaveProperty("Cookie");
    expect(await offlineDownloads(getDriver()).list()).toHaveLength(2);
    const library = new OfflineDownloads(new NodeDriver(mocks.state.root));
    const [entry] = await library.list();
    expect(entry?.files[0]?.available).toBe(true);
    expect((await library.video(entry!.files[0]!.id)).source.fileId).toBe(
      entry!.files[0]!.id,
    );
    expect(await readdir(join(mocks.state.root, "downloads"))).toHaveLength(2);
  } finally {
    await rm(mocks.state.root, { recursive: true, force: true });
  }
});
