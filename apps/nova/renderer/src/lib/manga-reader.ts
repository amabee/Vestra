import type { MangaChapter } from "../../../shared/manga";

export interface ReaderOptions {
  layout: "single" | "double" | "continuous" | "webtoon";
  direction: "ltr" | "rtl";
  fit: "height" | "width" | "page" | "original";
  zoom: number;
  firstPageAlone: boolean;
}
export const defaultReaderOptions: ReaderOptions = {
  layout: "single",
  direction: "ltr",
  fit: "height",
  zoom: 100,
  firstPageAlone: true,
};
export const readerOptionsKey = "vestra-manga-reader-v1";
export const seriesOptionsKey = (provider: string, book: string) =>
  `${readerOptionsKey}:${JSON.stringify([provider, book])}`;
export const isVerticalLayout = (layout: ReaderOptions["layout"]) =>
  layout === "continuous" || layout === "webtoon";
export function recommendLayout(
  width: number,
  height: number,
): ReaderOptions["layout"] | null {
  return width > 0 && height / width >= 2.5 ? "webtoon" : null;
}
export function parseReaderOptions(raw: string | null): ReaderOptions {
  try {
    const value = JSON.parse(raw ?? "null");
    return {
      layout: ["single", "double", "continuous", "webtoon"].includes(
        value?.layout,
      )
        ? value.layout
        : "single",
      direction: value?.direction === "rtl" ? "rtl" : "ltr",
      fit: ["height", "width", "page", "original"].includes(value?.fit)
        ? value.fit
        : "height",
      zoom:
        typeof value?.zoom === "number" && Number.isFinite(value.zoom)
          ? Math.min(200, Math.max(50, Math.round(value.zoom)))
          : 100,
      firstPageAlone:
        typeof value?.firstPageAlone === "boolean"
          ? value.firstPageAlone
          : true,
    };
  } catch {
    return { ...defaultReaderOptions };
  }
}
export function visiblePages(
  position: number,
  count: number,
  options: Pick<ReaderOptions, "layout" | "firstPageAlone">,
): number[] {
  if (count <= 0) return [];
  const page = Math.max(0, Math.min(Math.floor(position), count - 1));
  if (options.layout !== "double" || (options.firstPageAlone && page === 0))
    return [page];
  const offset = options.firstPageAlone ? 1 : 0;
  const first = offset + Math.floor((page - offset) / 2) * 2;
  return first + 1 < count ? [first, first + 1] : [first];
}
export function adjacentPage(
  position: number,
  count: number,
  step: -1 | 1,
  options: Pick<ReaderOptions, "layout" | "firstPageAlone">,
): number {
  const visible = visiblePages(position, count, options);
  if (!visible.length) return 0;
  if (step === 1) return Math.min(count - 1, visible[visible.length - 1]! + 1);
  return visiblePages(Math.max(0, visible[0]! - 1), count, options)[0]!;
}
export function chapterSequence(
  chapters: MangaChapter[],
  language: string,
  scanlator: string,
): MangaChapter[] {
  return chapters
    .filter(
      (c) =>
        (!language || c.language === language) &&
        (!scanlator || c.scanlator === scanlator),
    )
    .toSorted((a, b) => a.index - b.index);
}
export const chapterName = (chapter: MangaChapter) =>
  chapter.title || `Chapter ${chapter.chapter}`;

/**
 * The chapter to read after this one.
 *
 * A source can list the same chapter several times, by translator and by
 * language. The next one is the next number, in the language being read, and
 * from the same translator where they carried on.
 */
export function nextChapter(
  chapters: MangaChapter[],
  current: string,
): MangaChapter | null {
  const at = chapters.findIndex((row) => row.id === current);
  const from = chapters[at];
  if (!from) return null;
  const later = chapters
    .slice(at + 1)
    .filter((row) => !row.chapter || row.chapter !== from.chapter);
  const readable = later.filter((row) => row.language === from.language);
  const first = readable[0] ?? later[0];
  if (!first) return null;
  return (
    (readable.length ? readable : later).find(
      (row) =>
        !!row.chapter &&
        row.chapter === first.chapter &&
        row.scanlator === from.scanlator,
    ) ?? first
  );
}

/** Whole chapters skipped between two, as "Chapter 13" or "Chapters 13 to 15". */
export function missingBetween(
  chapter: MangaChapter,
  next: MangaChapter,
): string | null {
  if (!chapter.chapter.trim() || !next.chapter.trim()) return null;
  const first = Math.floor(Number(chapter.chapter)) + 1;
  const last = Math.ceil(Number(next.chapter)) - 1;
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first)
    return null;
  return first === last ? `Chapter ${first}` : `Chapters ${first} to ${last}`;
}

export function navigationKey(
  key: string,
  direction: ReaderOptions["direction"],
): -1 | 1 | null {
  if (key === "ArrowRight") return direction === "rtl" ? -1 : 1;
  if (key === "ArrowLeft") return direction === "rtl" ? 1 : -1;
  return null;
}

/** The part of an error a reader can use, without the plumbing around it. */
export const readerError = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "")
    .replace(/^(?:getPages|findChapterPages)\(\) failed: /, "");
