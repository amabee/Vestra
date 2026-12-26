import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { NodeDriver } from "@vestra/storage/node";
import { editLocalFiles, getLocalFiles } from "@vestra/storage";
import { settingsSchema } from "@vestra/types";
import { expect, it } from "vitest";
import { scanLibrary } from "./scanner";

it("keeps a match saved while a scan is walking the folders", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "vestra-scan-"));
  try {
    const videos = path.join(root, "videos");
    await mkdir(videos);
    await writeFile(path.join(videos, "Show - 01.mkv"), "x");
    const { library } = settingsSchema.parse({});
    library.folders = [
      {
        id: "videos",
        path: videos,
        label: "Videos",
        enabled: true,
        lastScannedAt: null,
        fileCount: 0,
      },
    ];
    const driver = new NodeDriver(path.join(root, "data"));
    expect((await scanLibrary(driver, library)).added).toBe(1);

    await writeFile(path.join(videos, "Show - 02.mkv"), "x");
    const matchedRef = {
      source: "anilist" as const,
      kind: "anime" as const,
      sourceId: "1",
    };
    // The match lands after the scan has started and before it saves.
    let landed = false;
    const exclusive = driver.exclusive.bind(driver);
    driver.exclusive = async (key, task) => {
      if (!landed) {
        landed = true;
        await editLocalFiles(driver, (files) =>
          files.map((file) => ({ ...file, matchedRef })),
        );
      }
      return exclusive(key, task);
    };
    const scan = await scanLibrary(driver, library);
    expect(scan.added).toBe(1);
    const files = await getLocalFiles(driver);
    expect(files).toHaveLength(2);
    expect(files.filter((file) => file.matchedRef)).toHaveLength(1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
