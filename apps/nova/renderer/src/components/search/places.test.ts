import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_SETTINGS } from "@vestra/types";
import { expect, test } from "vitest";
import { findPages, matchesWords, SETTINGS } from "./places";

const read = (file: string) =>
  readFileSync(resolve(import.meta.dirname, "../..", file), "utf8");
const page = [
  "components/settings/preferences.tsx",
  "components/settings/backups.tsx",
  "routes/system.tsx",
]
  .map(read)
  .join("\n");
/** Not settings: controls that belong to the Settings page itself. */
const notSettings = ["Search settings", "Settings sections", "Clear search"];

test("search offers every setting under the name on the Settings page", () => {
  const shown = [...page.matchAll(/(?<!-)\blabel="([^"]+)"/g)].map(
    ([, label]) => label!,
  );
  expect(SETTINGS.map((row) => row.label).toSorted()).toEqual(
    [...new Set(shown)].filter((row) => !notSettings.includes(row)).toSorted(),
  );
});

test("a switch in search changes the value the page shows", () => {
  for (const { label, toggle } of SETTINGS) {
    if (!toggle) continue;
    const group = DEFAULT_SETTINGS[toggle.group] as Record<string, unknown>;
    expect(typeof group[toggle.key], label).toBe("boolean");
    const row = page.slice(page.indexOf(`label="${label}"`)).split("/>")[0];
    expect(row, label).toContain(`.${toggle.key}}`);
  }
});

test("each setting opens the section it is in", () => {
  const sections: Record<string, string> = {
    GeneralPreferences: "app",
    AppearancePreferences: "interface",
    BrowsingPreferences: "browsing",
    PlaybackPreferences: "playback",
    LibraryPreferences: "library",
    TransferPreferences: "torrents",
    BackupPreferences: "backups",
    BackupFilePreferences: "backups",
  };
  for (const row of SETTINGS) {
    const before = page.slice(0, page.indexOf(`label="${row.label}"`));
    const panel = [...before.matchAll(/function (\w+Preferences)\(/g)].at(-1);
    expect(sections[panel![1]!], row.label).toBe(row.section);
  }
});

test("words match from their start, in any order", () => {
  expect(matchesWords("Manga card unread count", "unr man")).toBe(true);
  expect(matchesWords("Manga card unread count", "read")).toBe(false);
});

test("a page answers to other words only when nothing has that name", () => {
  const labels = (query: string) => findPages(query).map((page) => page.label);
  expect(labels("movies")).toEqual(["Films"]);
  expect(labels("anilist")).toEqual(["Accounts"]);
  expect(labels("watch history")).toEqual([]);
});
