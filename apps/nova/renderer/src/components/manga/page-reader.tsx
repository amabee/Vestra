import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  EyeOff,
  Maximize,
  Minimize,
  Settings,
} from "lucide-react";
import { ReaderImages } from "@/lib/reader-images";
import { ReaderProgress } from "./reader-progress";
import { ReaderSettings } from "./reader-settings";
import { bridge } from "@/lib/bridge";
import {
  adjacentPage,
  isVerticalLayout,
  navigationKey,
  parseReaderOptions,
  readerError,
  readerOptionsKey,
  recommendLayout,
  seriesOptionsKey,
  visiblePages,
  type ReaderOptions,
} from "@/lib/manga-reader";
import { editableTarget, type useReaderChrome } from "@/lib/use-reader-chrome";
import type { MangaPage } from "../../../../shared/manga";

const ImagesContext = createContext<{
  images: ReaderImages;
  reload?: () => void;
  changeSource?: () => void;
} | null>(null);
type Chrome = ReturnType<typeof useReaderChrome>;
type Dimensions = { width: number; height: number };
type PositionedPage = MangaPage & { ordinal: number };
export function PageReader({
  provider,
  book,
  chapter,
  pages,
  start,
  onNextChapter,
  ending,
  chrome,
  onSettingsChange,
  settingsOpen,
  chapterControl,
  onReloadChapter,
  onPosition,
  onChangeSource,
}: {
  provider: string;
  book: string;
  chapter: string;
  pages: MangaPage[];
  start: number;
  onNextChapter?: () => void;
  /** Shown after the last page. */
  ending: ReactNode;
  chrome: Chrome;
  onSettingsChange: (open: boolean) => void;
  settingsOpen: boolean;
  chapterControl: ReactNode;
  onReloadChapter?: () => void;
  onPosition?: (page: number) => void;
  onChangeSource?: () => void;
}) {
  const [page, setPage] = useState(
    Math.max(0, Math.min(start, pages.length - 1)),
  );
  const [jump, setJump] = useState({ page, serial: 0 });
  /** Turned past the last page. Pages that scroll have the ending below them. */
  const [ended, setEnded] = useState(false);
  const [options, setOptions] = useState<ReaderOptions>(() => {
    try {
      return parseReaderOptions(
        localStorage.getItem(seriesOptionsKey(provider, book)) ??
          localStorage.getItem(readerOptionsKey),
      );
    } catch {
      return parseReaderOptions(null);
    }
  });
  const [optionsError, setOptionsError] = useState("");
  const setSettingsOpen = onSettingsChange;
  const [images] = useState(
    () => new ReaderImages((handle) => bridge.manga.image(handle)),
  );
  const imageLease = useRef(0);
  useEffect(() => {
    const lease = ++imageLease.current;
    return () =>
      queueMicrotask(() => {
        // React development StrictMode immediately sets the effect up again.
        if (imageLease.current === lease) images.dispose();
      });
  }, [images]);
  const previousPosition = useRef(page);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const pointerStart = useRef({ x: 0, y: 0 });
  useEffect(() => () => clearTimeout(clickTimer.current), []);
  const [decoded, setDecoded] = useState<Set<number>>(() => new Set());
  useEffect(() => {
    onPosition?.(page);
  }, [page, onPosition]);
  const [recommendation, setRecommendation] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const zoom = (event: WheelEvent) => {
      if (
        !event.ctrlKey ||
        (event.target instanceof Element &&
          event.target.closest("[data-reader-chrome]"))
      )
        return;
      event.preventDefault();
      setOptions((old) => ({
        ...old,
        zoom: Math.max(
          50,
          Math.min(200, old.zoom + (event.deltaY < 0 ? 5 : -5)),
        ),
      }));
    };
    element.addEventListener("wheel", zoom, { passive: false });
    return () => element.removeEventListener("wheel", zoom);
  }, []);
  const vertical = isVerticalLayout(options.layout);
  const go = useCallback(
    (position: number) => {
      const next = Math.max(0, Math.min(position, pages.length - 1));
      setPage(next);
      setEnded(false);
      setJump((old) => ({ page: next, serial: old.serial + 1 }));
    },
    [pages.length],
  );
  const patch = (value: Partial<ReaderOptions>) => {
    setEnded(false);
    setOptions((old) => ({ ...old, ...value }));
    setJump((old) => ({ page, serial: old.serial + 1 }));
  };
  useEffect(() => {
    try {
      localStorage.setItem(
        seriesOptionsKey(provider, book),
        JSON.stringify(options),
      );
      setOptionsError("");
    } catch {
      setOptionsError(
        "Reader settings could not be remembered for this series.",
      );
    }
  }, [options, provider, book]);
  const visible = visiblePages(page, pages.length, options);
  const first = visible[0]!;
  const last = visible[visible.length - 1]!;
  // Right-to-left books turn the other way, so the arrows swap with them.
  const turn = vertical ? "ltr" : options.direction;
  const [Previous, Next] = vertical
    ? [ChevronUp, ChevronDown]
    : turn === "rtl"
      ? [ChevronRight, ChevronLeft]
      : [ChevronLeft, ChevronRight];
  const forward = useCallback(
    (held = false) => {
      if (last < pages.length - 1) return go(last + 1);
      const canvas = content.current?.querySelector("[data-strip]");
      const end = canvas?.querySelector("[data-reader-end]");
      const there =
        canvas && end
          ? end.getBoundingClientRect().top <
            canvas.getBoundingClientRect().top + canvas.clientHeight / 2
          : ended;
      // A key held down stops here rather than running through the next chapter.
      if (there) {
        if (!held) onNextChapter?.();
      } else if (end) end.scrollIntoView({ block: "center" });
      else setEnded(true);
    },
    [last, pages.length, go, ended, onNextChapter],
  );
  const back = useCallback(() => {
    if (ended) setEnded(false);
    else go(adjacentPage(page, pages.length, -1, options));
  }, [ended, go, page, pages.length, options]);
  const ready = visible.every((index) => decoded.has(index));
  const progress = useReadingProgress(provider, book, chapter, first, ready);
  const onDecoded = useCallback((index: number, size: Dimensions) => {
    setDecoded((old) => (old.has(index) ? old : new Set([...old, index])));
    if (recommendLayout(size.width, size.height) === "webtoon")
      setRecommendation(true);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSettingsOpen(false);
        return;
      }
      if (
        event.defaultPrevented ||
        event.shiftKey ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        editableTarget(event.target)
      )
        return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        setSettingsOpen(!settingsOpen);
        chrome.wake();
        return;
      }
      // Space on a focused button keeps its native activation behavior.
      if (
        event.key === " " &&
        event.target instanceof Element &&
        event.target.closest("button,a")
      )
        return;
      if (event.key === " " && vertical) {
        event.preventDefault();
        const canvas = content.current?.querySelector<HTMLElement>(
          '[aria-label="Vertical manga pages"]',
        );
        if (canvas)
          canvas.scrollBy({
            top: canvas.clientHeight * 0.85,
            behavior: "instant",
          });
        return;
      }
      const step =
        event.key === " " ? 1 : navigationKey(event.key, options.direction);
      if (step) {
        event.preventDefault();
        if (step === 1) forward(event.repeat);
        else back();
      } else if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        go(event.key === "Home" ? 0 : pages.length - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    page,
    pages.length,
    options,
    vertical,
    go,
    forward,
    back,
    chrome.wake,
    settingsOpen,
    setSettingsOpen,
  ]);
  useEffect(() => {
    const direction = page < previousPosition.current ? -1 : 1;
    previousPosition.current = page;
    const offsets = [1, 2, 3, 4, 5, 6, -1, -2];
    images.prefetch(
      offsets
        .map((offset) => pages[page + offset * direction]?.handle)
        .filter((value): value is string => !!value),
    );
  }, [page, pages, images]);
  const positioned = pages.map((value, ordinal) => ({ ...value, ordinal }));
  return (
    <ImagesContext.Provider
      value={{ images, reload: onReloadChapter, changeSource: onChangeSource }}
    >
      <div
        ref={content}
        className="reader-content"
        onPointerDown={(event) => {
          pointerStart.current = { x: event.clientX, y: event.clientY };
        }}
        onClick={(event) => {
          if (
            !(event.target instanceof Element) ||
            !event.target.closest("[data-reader-canvas]") ||
            event.target.closest("button,input,select,a") ||
            window.getSelection()?.toString()
          )
            return;
          if (
            Math.hypot(
              event.clientX - pointerStart.current.x,
              event.clientY - pointerStart.current.y,
            ) > 6
          )
            return;
          clearTimeout(clickTimer.current);
          if (event.detail < 2)
            clickTimer.current = setTimeout(chrome.toggleControls, 200);
        }}
        onDoubleClick={(event) => {
          clearTimeout(clickTimer.current);
          if (
            !(event.target instanceof Element) ||
            !event.target.closest("button,input,select,[data-reader-chrome]")
          )
            patch({ zoom: 100 });
        }}
      >
        {settingsOpen && (
          <div className="reader-settings" data-reader-chrome>
            <ReaderSettings
              options={options}
              onChange={patch}
              onReloadChapter={onReloadChapter}
              onClose={() => setSettingsOpen(false)}
            />
          </div>
        )}
        <div className="reader-notes" data-reader-chrome>
          {optionsError && (
            <div role="alert">
              <p>{optionsError}</p>
            </div>
          )}
          {progress.error && (
            <div role="alert">
              <p>Your place could not be saved: {progress.error}</p>
              <div className="player-actions">
                <button type="button" data-main="" onClick={progress.retry}>
                  Retry saving
                </button>
              </div>
            </div>
          )}
          {recommendation && !dismissed && !vertical && chrome.visible && (
            <div>
              <p>This chapter has tall pages. Try Webtoon mode?</p>
              <div className="player-actions">
                <button
                  type="button"
                  data-main=""
                  onClick={() => {
                    patch({ layout: "webtoon" });
                    setDismissed(true);
                  }}
                >
                  Use Webtoon
                </button>
                <button type="button" onClick={() => setDismissed(true)}>
                  Keep current layout
                </button>
              </div>
            </div>
          )}
        </div>
        {vertical ? (
          <ContinuousView
            key={options.layout}
            pages={positioned}
            options={options}
            jump={jump}
            onPosition={setPage}
            onDecoded={onDecoded}
            ending={ending}
          />
        ) : ended ? (
          <EndView>{ending}</EndView>
        ) : (
          <SpreadView
            key={visible.join(":")}
            pages={visible.map((index) => positioned[index]!)}
            options={options}
            onDecoded={onDecoded}
          />
        )}
        <footer
          data-reader-chrome
          inert={!chrome.visible}
          className="reader-foot"
        >
          <ReaderProgress
            pages={pages}
            page={first}
            last={last}
            images={images}
            onChange={go}
          />
          <div className="reader-bar">
            <div>{chapterControl}</div>
            <div
              data-reader-pagination
              data-direction={turn}
              style={{
                flexDirection: turn === "rtl" ? "row-reverse" : "row",
              }}
            >
              <button
                type="button"
                className="player-icon"
                title="Previous page"
                aria-label="Previous page"
                disabled={first === 0 && !ended}
                onClick={back}
              >
                <Previous aria-hidden="true" />
              </button>
              <span className="reader-count tabular-nums">
                {visible.length > 1 ? `${first + 1}–${last + 1}` : first + 1} of{" "}
                {pages.length}
              </span>
              {last === pages.length - 1 && onNextChapter && !ended ? (
                <button
                  type="button"
                  className="reader-next"
                  onClick={onNextChapter}
                >
                  Next chapter
                  <Next aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="player-icon"
                  title={ended ? "Next chapter" : "Next page"}
                  aria-label={ended ? "Next chapter" : "Next page"}
                  disabled={ended && !onNextChapter}
                  onClick={() => forward()}
                >
                  <Next aria-hidden="true" />
                </button>
              )}
            </div>
            <div data-reader-actions>
              <button
                type="button"
                className="player-icon"
                title="Reader settings (S)"
                aria-label="Reader settings"
                aria-expanded={settingsOpen}
                onClick={() => setSettingsOpen(!settingsOpen)}
              >
                <Settings aria-hidden="true" />
              </button>
              <button
                type="button"
                className="player-icon"
                title="Hide controls (I), click the page to bring them back"
                aria-label="Immersive reading"
                aria-pressed={chrome.immersive}
                onClick={chrome.toggleControls}
              >
                <EyeOff aria-hidden="true" />
              </button>
              <button
                type="button"
                className="player-icon"
                title={
                  chrome.fullscreen ? "Exit fullscreen (F)" : "Fullscreen (F)"
                }
                aria-label={
                  chrome.fullscreen ? "Exit fullscreen" : "Fullscreen"
                }
                onClick={() => void chrome.toggleFullscreen()}
              >
                {chrome.fullscreen ? (
                  <Minimize aria-hidden="true" />
                ) : (
                  <Maximize aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </footer>
      </div>
    </ImagesContext.Provider>
  );
}

function useReadingProgress(
  provider: string,
  book: string,
  chapter: string,
  page: number,
  ready: boolean,
) {
  const cache = useQueryClient();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    void bridge.manga.save(provider, book, chapter, page).then(
      () => {
        if (active) setError("");
        cache.setQueryData(["manga", provider, book, "progress"], {
          chapterId: chapter,
          page,
          updatedAt: new Date().toISOString(),
        });
        void cache.invalidateQueries({ queryKey: ["manga-unread"] });
        void cache.invalidateQueries({ queryKey: ["continue-shelf"] });
        void cache.invalidateQueries({
          queryKey: ["manga", provider, "recent"],
        });
      },
      (failure) => {
        if (active) setError(readerError(failure));
      },
    );
    return () => {
      active = false;
    };
  }, [provider, book, chapter, page, ready, cache, attempt]);
  return { error, retry: () => setAttempt((old) => old + 1) };
}

/** Takes the page's place, with the way on ready for Enter or Space. */
function EndView({ children }: { children: ReactNode }) {
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    view.current
      ?.querySelector<HTMLElement>("[data-main]")
      ?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={view} className="reader-canvas" data-ended data-reader-canvas>
      {children}
    </div>
  );
}

function SpreadView({
  pages,
  options,
  onDecoded,
}: {
  pages: PositionedPage[];
  options: ReaderOptions;
  onDecoded: (index: number, size: Dimensions) => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    setHeight(element.clientHeight);
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={canvas}
      className="reader-canvas"
      data-fit={options.fit}
      tabIndex={0}
      aria-label="Manga pages"
      data-reader-canvas
    >
      <div
        className="reader-spread"
        data-direction={options.direction}
        style={{
          width: `${options.zoom}%`,
          flexDirection: options.direction === "rtl" ? "row-reverse" : "row",
        }}
      >
        {pages.map((page) => (
          <div key={page.handle}>
            <PageImage
              page={page}
              options={options}
              height={height}
              onDecoded={(size) => onDecoded(page.ordinal, size)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function ContinuousView({
  pages,
  options,
  jump,
  onPosition,
  onDecoded,
  ending,
}: {
  ending: ReactNode;
  pages: PositionedPage[];
  options: ReaderOptions;
  jump: { page: number; serial: number };
  onPosition: (page: number) => void;
  onDecoded: (index: number, size: Dimensions) => void;
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const slots = useRef(new Map<number, HTMLDivElement>());
  const pending = useRef<number | null>(jump.page);
  const [target, setTarget] = useState<number | null>(jump.page);
  const [nearby, setNearby] = useState<Set<number>>(() => new Set([jump.page]));
  const sizes = useRef(new Map<number, Dimensions>());
  const observer = useRef<IntersectionObserver | null>(null);
  const frame = useRef(0);
  useEffect(() => {
    const interrupt = (event: KeyboardEvent) => {
      if (
        !editableTarget(event.target) &&
        [" ", "PageDown", "PageUp", "ArrowDown", "ArrowUp"].includes(event.key)
      ) {
        pending.current = null;
        setTarget(null);
      }
    };
    window.addEventListener("keydown", interrupt);
    return () => window.removeEventListener("keydown", interrupt);
  }, []);
  const register = useCallback(
    (index: number, element: HTMLDivElement | null) => {
      const prior = slots.current.get(index);
      if (prior) observer.current?.unobserve(prior);
      if (element) {
        slots.current.set(index, element);
        observer.current?.observe(element);
      } else slots.current.delete(index);
    },
    [],
  );
  const identify = useCallback(() => {
    const root = canvas.current;
    if (!root || pending.current !== null) return;
    const line =
      root.getBoundingClientRect().top + Math.min(120, root.clientHeight * 0.2);
    let best = 0;
    for (const [index, element] of slots.current) {
      if (element.getBoundingClientRect().top <= line) best = index;
      else break;
    }
    onPosition(best);
  }, [onPosition]);
  useEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        setNearby((old) => {
          const next = new Set(old);
          for (const entry of entries) {
            const index = Number((entry.target as HTMLElement).dataset.page);
            if (entry.isIntersecting) next.add(index);
            else next.delete(index);
          }
          return next;
        });
      },
      { root, rootMargin: "800px 0px" },
    );
    observer.current = io;
    for (const element of slots.current.values()) io.observe(element);
    return () => {
      observer.current = null;
      io.disconnect();
      cancelAnimationFrame(frame.current);
    };
  }, []);
  const finishJump = useCallback(
    (index: number) => {
      if (pending.current !== index) return;
      slots.current.get(index)?.scrollIntoView({ block: "start" });
      pending.current = null;
      setTarget(null);
      onPosition(index);
    },
    [onPosition],
  );
  useEffect(() => {
    pending.current = jump.page;
    setTarget(jump.page);
    const slot = slots.current.get(jump.page);
    slot?.scrollIntoView({ block: "start" });
    // A neighboring target may already be mounted and decoded; it will not emit
    // another load event. Release the jump lock before the next scroll.
    const frame = requestAnimationFrame(() => {
      const image = slot?.querySelector("img");
      if (image?.complete && image.naturalWidth > 0) finishJump(jump.page);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, finishJump]);
  const decoded = (index: number, size: Dimensions) => {
    sizes.current.set(index, size);
    onDecoded(index, size);
    if (pending.current === index) {
      requestAnimationFrame(() => {
        finishJump(index);
      });
    } else {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(identify);
    }
  };
  return (
    <div
      ref={canvas}
      className="reader-canvas"
      data-strip
      tabIndex={0}
      aria-label="Vertical manga pages"
      aria-busy={target !== null}
      data-reader-canvas
      onWheel={() => {
        pending.current = null;
        setTarget(null);
      }}
      onPointerDown={() => {
        pending.current = null;
        setTarget(null);
      }}
      onScroll={() => {
        cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(identify);
      }}
    >
      <div
        className="reader-strip"
        data-gap={options.layout === "continuous" || undefined}
        style={{
          width: `${options.zoom}%`,
          maxWidth: `${(900 * options.zoom) / 100}px`,
        }}
      >
        {pages.map((page) => (
          <ContinuousSlot
            key={page.handle}
            page={page}
            active={nearby.has(page.ordinal) || target === page.ordinal}
            size={sizes.current.get(page.ordinal)}
            onDecoded={(size) => decoded(page.ordinal, size)}
            register={register}
          />
        ))}
      </div>
      {ending}
    </div>
  );
}

function ContinuousSlot({
  page,
  active,
  size,
  onDecoded,
  register,
}: {
  page: PositionedPage;
  active: boolean;
  size?: Dimensions;
  onDecoded: (size: Dimensions) => void;
  register: (index: number, element: HTMLDivElement | null) => void;
}) {
  const [dimensions, setDimensions] = useState(size);
  const ref = useCallback(
    (element: HTMLDivElement | null) => register(page.ordinal, element),
    [register, page.ordinal],
  );
  // Keep the measured aspect ratio when the decoded image is released offscreen.
  return (
    <div ref={ref} data-page={page.ordinal}>
      <div
        style={{
          aspectRatio: dimensions
            ? `${dimensions.width} / ${dimensions.height}`
            : "2 / 3",
          overflowAnchor: "auto",
        }}
      >
        {active ? (
          <PageImage
            page={page}
            options={{
              layout: "webtoon",
              direction: "ltr",
              fit: "width",
              zoom: 100,
              firstPageAlone: false,
            }}
            height={0}
            onDecoded={(value) => {
              setDimensions(value);
              onDecoded(value);
            }}
          />
        ) : (
          <div
            className="h-full w-full"
            aria-label={`Page ${page.ordinal + 1}`}
          />
        )}
      </div>
    </div>
  );
}

function PageImage({
  page,
  options,
  height,
  onDecoded,
}: {
  page: PositionedPage;
  options: ReaderOptions;
  height: number;
  onDecoded: (size: Dimensions) => void;
}) {
  const {
    images,
    reload: reloadChapter,
    changeSource,
  } = useContext(ImagesContext)!;
  const image = useQuery({
    queryKey: ["manga-image", page.handle],
    queryFn: () => images.load(page.handle),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
  const [decodeError, setDecodeError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (image.isPending || image.isFetching)
    return (
      <div
        role="status"
        className="reader-wait"
        style={{ height: height ? height - 16 : undefined }}
      >
        <i className="reader-spinner" />
        Loading page {page.ordinal + 1}…
      </div>
    );
  if (image.error || decodeError)
    return (
      <div
        role="alert"
        className="reader-failed"
        style={{ height: height ? height - 16 : undefined }}
      >
        <h3>Page {page.ordinal + 1} did not load</h3>
        <p>
          {decodeError
            ? "The picture is damaged. Your place in the chapter was not changed."
            : readerError(image.error)}
        </p>
        <div className="player-actions">
          <button
            type="button"
            data-main=""
            onClick={() => {
              images.invalidate(page.handle);
              setDecodeError(false);
              setAttempt((old) => old + 1);
              void image.refetch();
            }}
          >
            Retry image
          </button>
          {reloadChapter && (
            <button type="button" onClick={reloadChapter}>
              Refresh chapter
            </button>
          )}
          {changeSource && (
            <button type="button" onClick={changeSource}>
              Change source
            </button>
          )}
        </div>
      </div>
    );
  const maxHeight = height
    ? (Math.max(1, height - 16) * options.zoom) / 100
    : undefined;
  return (
    <img
      key={attempt}
      src={image.data}
      alt={`Page ${page.ordinal + 1}`}
      className={`block object-contain ${options.fit === "original" || options.fit === "height" ? "max-w-none" : "max-w-full"}`}
      style={
        options.fit === "width"
          ? { width: "100%", height: "auto" }
          : options.fit === "original"
            ? { zoom: options.zoom / 100 }
            : {
                maxHeight,
                ...(options.fit === "page"
                  ? { maxWidth: "100%", width: "auto", height: "auto" }
                  : {}),
              }
      }
      onLoad={(event) =>
        onDecoded({
          width: event.currentTarget.naturalWidth,
          height: event.currentTarget.naturalHeight,
        })
      }
      onError={() => setDecodeError(true)}
    />
  );
}
