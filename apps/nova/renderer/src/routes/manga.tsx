import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, List } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { WindowControls } from "@/components/chrome/window-controls";
import { ChapterEnd } from "@/components/manga/chapter-end";
import { ChapterPanel } from "@/components/manga/chapter-panel";
import { MangaLibrary } from "@/components/manga/manga-library";
import { PageReader } from "@/components/manga/page-reader";
import { ReaderNotice } from "@/components/manga/reader-notice";
import { bridge } from "@/lib/bridge";
import { chapterSequence, nextChapter, readerError } from "@/lib/manga-reader";
import { useReaderChrome } from "@/lib/use-reader-chrome";
import type { MangaBook } from "../../../shared/manga";
import "@/components/player/player.css";
import "@/components/manga/reader.css";

export function MangaRoute() {
  return (
    <MangaLibrary
      renderReader={(
        provider,
        book,
        onBack,
        chapter,
        backLabel,
        onChangeSource,
      ) => (
        <BookReader
          key={`${provider}:${book.id}`}
          provider={provider}
          book={book}
          onBack={onBack}
          initialChapter={chapter}
          backLabel={backLabel ?? "Details"}
          onChangeSource={onChangeSource}
        />
      )}
    />
  );
}
export function BookReader({
  provider,
  book,
  onBack,
  initialChapter,
  backLabel = "Manga",
  onChangeSource,
}: {
  provider: string;
  book: MangaBook;
  onBack: () => void;
  initialChapter?: string;
  backLabel?: string;
  onChangeSource?: () => void;
}) {
  const chapters = useQuery({
    queryKey: ["manga", provider, book.id, "chapters"],
    queryFn: () => bridge.manga.chapters(provider, book.id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const progress = useQuery({
    queryKey: ["manga", provider, book.id, "progress"],
    queryFn: () => bridge.manga.progress(provider, book.id),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const [selected, setSelected] = useState(initialChapter ?? "");
  const [language, setLanguage] = useState("");
  const [scanlator, setScanlator] = useState("");
  const [chaptersOpen, setChaptersOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const chrome = useReaderChrome();
  const changeSettings = useCallback((open: boolean) => {
    setSettingsOpen(open);
    if (open) setChaptersOpen(false);
  }, []);
  useEffect(() => {
    if (chrome.immersive) {
      setChaptersOpen(false);
      setSettingsOpen(false);
    }
  }, [chrome.immersive]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setChaptersOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const ordered = chapterSequence(chapters.data ?? [], language, scanlator);
  const languages = [
    ...new Set(
      chapters.data?.map((c) => c.language).filter((v): v is string => !!v),
    ),
  ];
  const scanlators = [
    ...new Set(
      chapters.data?.map((c) => c.scanlator).filter((v): v is string => !!v),
    ),
  ];
  const fallback =
    ordered.find((c) => c.id === progress.data?.chapterId)?.id ??
    ordered[0]?.id ??
    "";
  const chapter = ordered.some((c) => c.id === selected) ? selected : fallback;
  const chapterIndex = ordered.findIndex((c) => c.id === chapter);
  const requestedChapter = selected || progress.data?.chapterId;
  const missingChapter =
    !!requestedChapter &&
    ordered.length > 0 &&
    !ordered.some((row) => row.id === requestedChapter);
  const open = ordered[chapterIndex];
  const following = nextChapter(ordered, chapter);
  return (
    <section aria-label="Manga reader" className="player reader">
      <header
        data-reader-chrome
        inert={!chrome.visible}
        className="reader-head"
      >
        <div>
          <button type="button" className="reader-link" onClick={onBack}>
            <ArrowLeft aria-hidden="true" />
            <span>{backLabel}</span>
          </button>
        </div>
        <div className="reader-title">
          <h2 data-reader-title title={book.title}>
            {book.title}
          </h2>
          <p>{open ? open.title || `Chapter ${open.chapter}` : "No chapter"}</p>
        </div>
        <div>
          {onChangeSource && (
            <button
              type="button"
              className="reader-link"
              onClick={onChangeSource}
            >
              Change source
            </button>
          )}
          {!chrome.fullscreen && <WindowControls />}
        </div>
      </header>
      {chrome.error && (
        <div className="reader-notes">
          <div role="alert">{chrome.error}</div>
        </div>
      )}
      {chaptersOpen && (
        <ChapterPanel
          chapters={ordered}
          current={chapter}
          languages={languages}
          scanlators={scanlators}
          language={language}
          scanlator={scanlator}
          onLanguage={setLanguage}
          onScanlator={setScanlator}
          onChoose={(id, keepOpen) => {
            setSelected(id);
            if (!keepOpen) setChaptersOpen(false);
          }}
          onClose={() => setChaptersOpen(false)}
        />
      )}
      {chapters.isPending || progress.isPending ? (
        <ReaderNotice role="status">Loading chapters…</ReaderNotice>
      ) : chapters.isLoadingError ? (
        <ReaderNotice
          role="alert"
          title="Chapters could not load"
          actions={
            <button
              type="button"
              data-main=""
              onClick={() => void chapters.refetch()}
            >
              Retry chapters
            </button>
          }
        >
          {readerError(chapters.error)}
        </ReaderNotice>
      ) : progress.isLoadingError ? (
        <ReaderNotice
          role="alert"
          title="Could not read saved progress"
          actions={
            <button
              type="button"
              data-main=""
              onClick={() => void progress.refetch()}
            >
              Retry saved progress
            </button>
          }
        >
          {readerError(progress.error)}
        </ReaderNotice>
      ) : missingChapter ? (
        <ReaderNotice
          role="alert"
          title="The saved chapter is no longer available"
          actions={
            <button
              type="button"
              data-main=""
              onClick={() => setChaptersOpen(true)}
            >
              Choose chapter
            </button>
          }
        >
          The source removed it, or a filter hides it. Your reading position has
          been kept.
        </ReaderNotice>
      ) : ordered.length ? (
        <ChapterReader
          key={chapter}
          provider={provider}
          book={book.id}
          chapter={chapter}
          start={progress.data?.chapterId === chapter ? progress.data.page : 0}
          onNextChapter={
            following ? () => setSelected(following.id) : undefined
          }
          ending={
            open && (
              <ChapterEnd
                chapter={open}
                next={following}
                mixedLanguages={languages.length > 1}
                onNext={() => following && setSelected(following.id)}
                onChoose={() => setChaptersOpen(true)}
                onLeave={onBack}
                leaveLabel={backLabel.toLowerCase()}
                onChangeSource={onChangeSource}
              />
            )
          }
          chrome={chrome}
          settingsOpen={settingsOpen}
          onSettingsChange={changeSettings}
          onChangeSource={onChangeSource}
          onChooseChapter={() => setChaptersOpen(true)}
          chapterControl={
            <button
              type="button"
              className="reader-link"
              title="Choose chapter"
              aria-label="Choose chapter"
              aria-expanded={chaptersOpen}
              aria-controls="reader-chapters"
              onClick={() => {
                setChaptersOpen(!chaptersOpen);
                setSettingsOpen(false);
              }}
            >
              <List aria-hidden="true" />
              <span>{open ? `Chapter ${open.chapter}` : "Chapters"}</span>
            </button>
          }
        />
      ) : (
        <ReaderNotice
          title="No chapters here"
          actions={
            <button
              type="button"
              data-main=""
              onClick={() => void chapters.refetch()}
            >
              Refresh chapters
            </button>
          }
        >
          This source has no chapters for this title that match your filters.
        </ReaderNotice>
      )}
    </section>
  );
}
function ChapterReader({
  provider,
  book,
  chapter,
  start,
  onNextChapter,
  ending,
  chrome,
  onSettingsChange,
  settingsOpen,
  chapterControl,
  onChangeSource,
  onChooseChapter,
}: {
  provider: string;
  book: string;
  chapter: string;
  start: number;
  onNextChapter?: () => void;
  ending: ReactNode;
  chrome: ReturnType<typeof useReaderChrome>;
  onSettingsChange: (open: boolean) => void;
  settingsOpen: boolean;
  chapterControl: ReactNode;
  onChangeSource?: () => void;
  onChooseChapter: () => void;
}) {
  const position = useRef(start);
  const rememberPosition = useCallback((page: number) => {
    position.current = page;
  }, []);
  const pages = useQuery({
    queryKey: ["manga", provider, book, chapter, "pages"],
    queryFn: () => bridge.manga.pages(provider, book, chapter),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const reload = () => {
    if (pages.isFetching) return;
    void pages.refetch();
  };
  if (pages.isPending || pages.isFetching)
    return (
      <ReaderNotice role="status">
        {pages.data ? "Refreshing chapter…" : "Loading pages…"}
      </ReaderNotice>
    );
  const elsewhere = (
    <>
      <button type="button" onClick={onChooseChapter}>
        Choose chapter
      </button>
      {onChangeSource && (
        <button type="button" onClick={onChangeSource}>
          Change source
        </button>
      )}
    </>
  );
  if (pages.error)
    return (
      <ReaderNotice
        role="alert"
        title="This chapter did not load"
        actions={
          <>
            <button type="button" data-main="" onClick={reload}>
              Retry
            </button>
            {elsewhere}
          </>
        }
      >
        {readerError(pages.error)}
      </ReaderNotice>
    );
  if (!pages.data.length)
    return (
      <ReaderNotice
        title="This chapter has no pages"
        actions={
          <>
            <button type="button" data-main="" onClick={reload}>
              Refresh chapter
            </button>
            {elsewhere}
          </>
        }
      >
        The source returned an empty chapter.
      </ReaderNotice>
    );
  return (
    <PageReader
      key={pages.data[0]?.handle}
      provider={provider}
      book={book}
      chapter={chapter}
      pages={pages.data}
      start={position.current}
      onPosition={rememberPosition}
      onReloadChapter={reload}
      onChangeSource={onChangeSource}
      onNextChapter={onNextChapter}
      ending={ending}
      chrome={chrome}
      onSettingsChange={onSettingsChange}
      settingsOpen={settingsOpen}
      chapterControl={chapterControl}
    />
  );
}
