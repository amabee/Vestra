import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchTrackerTorrent,
  isTrackerTorrent,
  searchLstTorrents,
  searchTorrentClaw,
  saveTorrentClawKey,
} from "./tracker-torrents";

const mock = vi.hoisted(() => ({
  read: vi.fn(),
  request: vi.fn(),
  bytes: vi.fn(),
  write: vi.fn(),
  rename: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("node:fs/promises", () => ({
  readFile: mock.read,
  writeFile: mock.write,
  rename: mock.rename,
  rm: mock.remove,
  mkdir: vi.fn(),
}));
vi.mock("electron", () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => "gnome_libsecret",
    decryptString: (bytes: Buffer) => bytes.toString(),
    encryptString: () => Buffer.from("fixture-encrypted"),
  },
}));
vi.mock("./services", () => ({ resolveDataDir: () => "test" }));
vi.mock("./safe-fetch", () => ({
  safeFetch: mock.request,
  safeFetchBytes: mock.bytes,
}));

afterEach(() => vi.resetAllMocks());

describe("TorrentClaw", () => {
  it("checks the API key before committing encrypted credentials", async () => {
    const key = "tc_live_fixture_api_key_01";
    mock.read.mockResolvedValue(Buffer.from(key));
    mock.request.mockResolvedValueOnce({ status: 403, body: "" });
    await expect(saveTorrentClawKey(key)).rejects.toThrow(
      "rejected your API key",
    );
    expect(mock.write).not.toHaveBeenCalled();
    mock.request.mockResolvedValueOnce({ status: 200, body: '{"results":[]}' });
    await expect(saveTorrentClawKey(key)).resolves.toMatchObject({
      configured: true,
    });
    expect(mock.write).toHaveBeenCalledWith(
      expect.stringContaining("torrentclaw-token.enc."),
      Buffer.from("fixture-encrypted"),
      { mode: 0o600 },
    );
    expect(mock.rename).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringMatching(/torrentclaw-token\.enc$/),
    );
  });
  it("sends the user's key as a bearer header and returns only canonical magnets", async () => {
    const key = "tc_live_fixture_api_key_01";
    const hash = "a".repeat(40);
    mock.read.mockResolvedValue(Buffer.from(key));
    mock.request.mockResolvedValue({
      status: 200,
      body: JSON.stringify({
        results: [
          {
            title: "Example",
            torrents: [
              {
                infoHash: hash,
                season: 1,
                episode: 2,
                quality: "1080p",
                seeders: 20,
                magnetUrl: "ignored",
              },
              { infoHash: hash.toUpperCase(), quality: "720p" },
              { infoHash: "malformed" },
            ],
          },
        ],
      }),
    });
    await expect(searchTorrentClaw("A & B")).resolves.toEqual([
      {
        name: "Example S01E02 1080p",
        seeds: 20,
        link: "magnet:?xt=urn:btih:" + hash.toUpperCase(),
      },
    ]);
    expect(mock.read.mock.calls[0]?.[0]).toMatch(/torrentclaw-token\.enc$/);
    expect(mock.request).toHaveBeenCalledWith({
      url: "https://torrentclaw.com/api/v1/search?q=A+%26+B&genre=Animation&limit=10",
      headers: { Accept: "application/json", Authorization: "Bearer " + key },
      maxBytes: 512 * 1024,
    });
  });

  it("reports quotas and missing keys without exposing upstream response bodies", async () => {
    mock.read.mockRejectedValueOnce(
      Object.assign(new Error(), { code: "ENOENT" }),
    );
    await expect(searchTorrentClaw("Title")).rejects.toThrow(
      "your own free API key",
    );
    expect(mock.request).not.toHaveBeenCalled();
    mock.read.mockResolvedValue(Buffer.from("tc_live_fixture_api_key_01"));
    mock.request.mockResolvedValue({
      status: 429,
      body: "private upstream error",
    });
    await expect(searchTorrentClaw("Title")).rejects.toThrow(
      "hit its request limit",
    );
  });
});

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
