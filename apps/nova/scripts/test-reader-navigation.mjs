import { build } from "esbuild";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const scratch = await mkdtemp(join(tmpdir(), "vestra-reader-navigation-"));
after(() => rm(scratch, { recursive: true, force: true }));
await build({
  entryPoints: [join(root, "apps/nova/renderer/src/lib/manga-reader.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: join(scratch, "reader.cjs"),
});
const {
  adjacentPage,
  visiblePages,
  chapterSequence,
  navigationKey,
  nextChapter,
  missingBetween,
  parseReaderOptions,
  seriesOptionsKey,
  isVerticalLayout,
  recommendLayout,
} = createRequire(import.meta.url)(join(scratch, "reader.cjs"));
test("the next chapter is the next number, in the same language and hands", () => {
  const row = (id, chapter, language, scanlator) => ({
    id,
    title: "",
    chapter,
    index: 0,
    language,
    scanlator,
  });
  const rows = [
    row("1a", "1", "en", "A"),
    row("1b", "1", "en", "B"),
    row("1f", "1", "fr", "C"),
    row("2f", "2", "fr", "C"),
    row("2b", "2", "en", "B"),
    row("2a", "2", "en", "A"),
    row("3b", "3", "en", "B"),
  ];
  assert.equal(nextChapter(rows, "1a").id, "2a");
  assert.equal(nextChapter(rows, "1b").id, "2b");
  assert.equal(nextChapter(rows, "2a").id, "3b", "another translator goes on");
  assert.equal(nextChapter(rows, "1f").id, "2f");
  assert.equal(nextChapter(rows, "3b"), null);
  assert.equal(nextChapter(rows, "gone"), null);
  const unnumbered = [row("x", ""), row("y", "")];
  assert.equal(nextChapter(unnumbered, "x").id, "y");
});
test("chapters a source leaves out are named", () => {
  const gap = (from, to) => missingBetween({ chapter: from }, { chapter: to });
  assert.equal(gap("12", "13"), null);
  assert.equal(gap("12", "12.5"), null);
  assert.equal(gap("12.5", "13"), null);
  assert.equal(gap("12", "14"), "Chapter 13");
  assert.equal(gap("12", "16"), "Chapters 13 to 15");
  assert.equal(gap("Extra", "14"), null);
  assert.equal(gap("", "14"), null);
});
test("double pages preserve cover and final odd page without skipping", () => {
  const options = { layout: "double", firstPageAlone: true };
  assert.deepEqual(visiblePages(0, 6, options), [0]);
  assert.deepEqual(visiblePages(2, 6, options), [1, 2]);
  assert.deepEqual(visiblePages(5, 6, options), [5]);
  assert.equal(adjacentPage(0, 6, 1, options), 1);
  assert.equal(adjacentPage(2, 6, 1, options), 3);
  assert.equal(adjacentPage(3, 6, -1, options), 1);
  assert.equal(adjacentPage(5, 6, 1, options), 5);
  assert.deepEqual(
    visiblePages(4, 5, { ...options, firstPageAlone: false }),
    [4],
  );
});
test("RTL reverses arrow navigation while logical pages stay in source order", () => {
  assert.equal(navigationKey("ArrowLeft", "rtl"), 1);
  assert.equal(navigationKey("ArrowRight", "rtl"), -1);
  assert.equal(navigationKey("ArrowRight", "ltr"), 1);
  assert.equal(navigationKey("Space", "ltr"), null);
});

test("single-page navigation clamps chapter boundaries and handles empty chapters", () => {
  const options = { layout: "single", firstPageAlone: true };
  assert.equal(adjacentPage(0, 3, -1, options), 0);
  assert.equal(adjacentPage(2, 3, 1, options), 2);
  assert.deepEqual(visiblePages(99, 3, options), [2]);
  assert.deepEqual(visiblePages(0, 0, options), []);
});
test("chapter filtering respects provider indices and fractional labels", () => {
  const chapters = [
    { id: "b", index: 2, chapter: "1.5", language: "en", scanlator: "A" },
    { id: "a", index: 1, chapter: "1", language: "en", scanlator: "A" },
    { id: "c", index: 0, chapter: "1", language: "fr", scanlator: "B" },
  ];
  assert.deepEqual(
    chapterSequence(chapters, "en", "A").map((c) => c.id),
    ["a", "b"],
  );
  assert.deepEqual(
    chapters.map((c) => c.id),
    ["b", "a", "c"],
  );
});
test("malformed local reader preferences recover and zoom stays bounded", () => {
  assert.equal(parseReaderOptions("{broken").layout, "single");
  assert.equal(parseReaderOptions('{"zoom":999,"direction":"rtl"}').zoom, 200);
  assert.equal(parseReaderOptions('{"zoom":0}').zoom, 50);
  assert.equal(parseReaderOptions('{"zoom":"bad","layout":"bad"}').zoom, 100);
});
test("vertical layouts advance one image without applying spread alignment", () => {
  for (const layout of ["continuous", "webtoon"]) {
    const options = { layout, firstPageAlone: true };
    assert.deepEqual(visiblePages(2, 7, options), [2]);
    assert.equal(adjacentPage(2, 7, 1, options), 3);
    assert.equal(adjacentPage(2, 7, -1, options), 1);
    assert.equal(isVerticalLayout(layout), true);
    assert.equal(parseReaderOptions(JSON.stringify({ layout })).layout, layout);
  }
  assert.equal(isVerticalLayout("double"), false);
});
test("series preferences remain distinct across providers and preserve new fitting options", () => {
  assert.notEqual(seriesOptionsKey("a", "b:c"), seriesOptionsKey("a:b", "c"));
  assert.notEqual(
    seriesOptionsKey("one", "book"),
    seriesOptionsKey("two", "book"),
  );
  for (const fit of ["height", "width", "page", "original"])
    assert.equal(parseReaderOptions(JSON.stringify({ fit })).fit, fit);
});
test("only tall decoded images recommend webtoon mode", () => {
  assert.equal(recommendLayout(800, 3200), "webtoon");
  assert.equal(recommendLayout(800, 1100), null);
  assert.equal(recommendLayout(0, 3200), null);
});
