import { describe, expect, it, vi } from "vitest";
import { parseManifest } from "@vestra/extension-host";
import { searchTorrentExtension } from "./torrent-extensions";

const fixtures = vi.hoisted(() => ({
  installed: vi.fn(),
  call: vi.fn(),
  active: vi.fn(),
  claw: vi.fn(),
}));
vi.mock("./tracker-torrents", () => ({
  searchTorrentClaw: fixtures.claw,
  torrentClawHost: "torrentclaw.com",
  torrentClawId: "vestra-torrentclaw",
}));
vi.mock("@vestra/extension-host/store", () => ({
  listInstalled: fixtures.installed,
}));
vi.mock("./extensions", () => ({
  callExtension: fixtures.call,
  listLoadedExtensions: fixtures.active,
}));
vi.mock("./services", () => ({ getDriver: () => ({}) }));

const manifest = {
  id: "test-torrents",
  name: "Torrent fixture",
  main: "index.js",
  version: "1.0.0",
  role: "torrent-source",
  sdkVersion: "1.11.0",
  permissions: ["network"],
  hosts: ["archive.org"],
};

describe("native torrent search", () => {
  it("uses TorrentClaw in the main process only after its network grant is approved", async () => {
    const id = "vestra-torrentclaw";
    const record = {
      id,
      manifest: { role: "torrent-source" },
      integrity: "initial",
      grant: { granted: ["network"], allowedHosts: ["torrentclaw.com"] },
    };
    fixtures.active.mockReturnValue([id]);
    fixtures.installed.mockResolvedValue([record]);
    fixtures.claw.mockResolvedValue([]);
    fixtures.call.mockClear();
    await expect(searchTorrentExtension(id, "Title")).resolves.toEqual([]);
    expect(fixtures.claw).toHaveBeenCalledWith("Title");
    expect(fixtures.call).not.toHaveBeenCalled();
    fixtures.installed.mockResolvedValue([
      { ...record, grant: { ...record.grant, allowedHosts: [] } },
    ]);
    await expect(searchTorrentExtension(id, "Title")).rejects.toThrow(
      "extension permissions",
    );
    expect(fixtures.claw).toHaveBeenCalledTimes(1);
  });
  it("limits the extension role to its API and basic network grants", () => {
    expect(parseManifest(manifest).errors).toEqual([]);
    expect(
      parseManifest({ ...manifest, sdkVersion: "1.10.0" }).manifest,
    ).toBeNull();
    expect(
      parseManifest({ ...manifest, permissions: ["network", "library:read"] })
        .manifest,
    ).toBeNull();
  });

  it("accepts only authorized downloads and ignores disabled sources", async () => {
    const id = manifest.id;
    const archive =
      "https://archive.org/download/example/example_archive.torrent";
    const base = "magnet:?xt=urn:btih:" + "a".repeat(40);
    const record = {
      id,
      manifest,
      integrity: "fixture",
      grant: { granted: ["network"], allowedHosts: ["archive.org"] },
    };
    fixtures.active.mockReturnValue([id]);
    fixtures.installed.mockResolvedValue([record]);
    fixtures.call.mockResolvedValue(
      [
        archive,
        base + "&ws=http://localhost",
        "file:///bad",
        "https://evil.example/payload.torrent",
      ].map((link) => ({ name: "Torrent", seeds: null, link })),
    );
    const results = await searchTorrentExtension(id, "test");
    expect(results.map(({ link }) => link)).toEqual([archive, base]);
    expect(fixtures.call).toHaveBeenCalledWith(id, "searchTorrents", ["test"]);
    fixtures.installed.mockResolvedValue([{ ...record, enabled: false }]);
    await expect(searchTorrentExtension(id, "test")).rejects.toThrow(
      "disabled",
    );
  });

  it("allows fixed ACG.RIP torrent paths only for the granted source", async () => {
    const id = "vestra-acg-rip-torrents";
    const link = "https://acg.rip/t/123.torrent";
    const record = {
      id,
      manifest: { role: "torrent-source" },
      integrity: "fixture",
      grant: { granted: ["network"], allowedHosts: ["acg.rip"] },
    };
    fixtures.active.mockReturnValue([id]);
    fixtures.call.mockResolvedValue(
      [link, link + "?source=other"].map((value) => ({
        link: value,
        name: "Fixture",
        seeds: null,
      })),
    );
    fixtures.installed.mockResolvedValue([record]);
    expect(await searchTorrentExtension(id, "fixture")).toEqual([
      { link, name: "Fixture", seeds: null },
    ]);
    fixtures.installed.mockResolvedValue([
      { ...record, grant: { granted: ["network"], allowedHosts: [] } },
    ]);
    expect(await searchTorrentExtension(id, "fixture")).toEqual([]);
  });
});
