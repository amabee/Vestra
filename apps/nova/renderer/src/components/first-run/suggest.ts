import { healthOf } from "@vestra/provider-sdk/marketplace";
import { canInstall } from "@/components/extensions/install-review";
import type { BrowseEntry } from "@/lib/bridge";
import { matchesExtensionCategory } from "@/lib/extension-category";

export type Want = "anime" | "manga" | "screen" | "files";
export type SourceWant = Exclude<Want, "files">;

/** What each choice needs from the extension catalogue. */
const CATEGORIES: Record<SourceWant, string[]> = {
  anime: ["onlinestream-provider"],
  manga: ["manga-provider"],
  screen: ["movie", "tv"],
};

export const entryKey = (entry: BrowseEntry) =>
  `${entry.registryUrl}:${entry.id}`;

const covers = (entry: BrowseEntry, want: SourceWant) =>
  CATEGORIES[want].filter((category) =>
    matchesExtensionCategory(entry, category),
  ).length;

const isAdult = (entry: BrowseEntry) =>
  entry.adult === true || /18\s*\+|hentai/i.test(entry.name);

/** Sources worth offering to someone who has never seen the list before. */
export function offersFor(entries: readonly BrowseEntry[], want: SourceWant) {
  return entries.filter(
    (entry) =>
      covers(entry, want) > 0 &&
      canInstall(entry) &&
      healthOf(entry) === "working" &&
      !entry.tags.includes("experimental") &&
      !isAdult(entry),
  );
}

export function installedFor(
  entries: readonly BrowseEntry[],
  want: SourceWant,
  ids: readonly string[],
) {
  return entries.find(
    (entry) => ids.includes(entry.id) && covers(entry, want) > 0,
  );
}

const inLanguage = (entry: BrowseEntry, language: string) =>
  entry.lang === "multi" || entry.lang === language;

/** Best first: written for this language, and covering films as well as TV. */
export function offersIn(
  offers: readonly BrowseEntry[],
  want: SourceWant,
  language: string,
) {
  const rank = (entry: BrowseEntry) =>
    covers(entry, want) * 2 + (entry.lang === language ? 1 : 0);
  return offers
    .filter((entry) => inLanguage(entry, language))
    .toSorted((a, b) => rank(b) - rank(a));
}

/** Everything on offer, with the ones in this language on top. */
export function offersByLanguage(
  offers: readonly BrowseEntry[],
  want: SourceWant,
  language: string,
) {
  const first = offersIn(offers, want, language);
  return [...first, ...offers.filter((entry) => !first.includes(entry))];
}

const names = new Intl.DisplayNames(["en"], { type: "language" });
export function languageName(code: string) {
  if (code === "multi") return "Several languages";
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}
