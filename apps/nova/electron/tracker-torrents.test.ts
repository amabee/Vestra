import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchTrackerTorrent,
  isTrackerTorrent,
  searchLstTorrents,
} from "./tracker-torrents";

const mock = vi.hoisted(() => ({
  read: vi.fn(),
  request: vi.fn(),
  bytes: vi.fn(),
}));
vi.mock("node:fs/promises", () => ({ readFile: mock.read }));
vi.mock("electron", () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    decryptString: (bytes: Buffer) => bytes.toString(),
  },
}));
vi.mock("./services", () => ({ resolveDataDir: () => "test" }));
vi.mock("./safe-fetch", () => ({
  safeFetch: mock.request,
  safeFetchBytes: mock.bytes,
}));

afterEach(() => vi.resetAllMocks());

describe("tracker torrent files", () => {
  const key = "fixture-api-token-001";
  const url = "https://lst.gg/torrent/download/123.fixture-rss-key-123";
  const body = Buffer.from("d4:infodee");

  it("keeps LST credentials outside search results and uses the signed link to obtain the file", async () => {
    mock.read.mockResolvedValue(Buffer.from(key));
    mock.request.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        data: [
          { attributes: { name: "Fixture", seeders: 4, download_link: url } },
          {
            attributes: {
              name: "Invalid",
              download_link:
                "https://example.com/torrent/download/123.fixture-rss-key-123",
            },
          },
        ],
      }),
    });
    mock.bytes.mockResolvedValue(body);
    const matches = await searchLstTorrents("A & B");
    expect(matches).toEqual([
      {
        link: expect.stringMatching(/^vestra-lst:/),
        name: "Fixture",
        seeds: 4,
      },
    ]);
    expect(mock.request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: expect.stringMatching(
          /^https:\/\/lst\.gg\/api\/torrents\/filter\?name=A\+%26\+B&/,
        ),
        headers: { Accept: "application/json", Authorization: "Bearer " + key },
      }),
    );
    expect(await fetchTrackerTorrent(matches[0]!.link)).toEqual(body);
    expect(mock.bytes).toHaveBeenCalledWith({ url, maxBytes: 2 * 1024 * 1024 });
  });

  it("rejects signed-link lookalikes and sanitizes upstream errors", async () => {
    expect(isTrackerTorrent("https://acg.rip/t/123.torrent")).toBe(true);
    expect(
      isTrackerTorrent(
        "https://acg.rip/t/123.torrent?redirect=https://elsewhere.example",
      ),
    ).toBe(false);
    await expect(fetchTrackerTorrent(url)).rejects.toThrow(/expired/);
    expect(mock.bytes).not.toHaveBeenCalled();
    mock.read.mockResolvedValue(Buffer.from(key));
    mock.request.mockRejectedValue(new Error(key));
    await expect(searchLstTorrents("Title")).rejects.toThrow(
      "LST did not accept the request.",
    );
  });
});
