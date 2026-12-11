import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";

import { AnimeCarousel } from "@/components/media/anime-hub-cards";
import { bridge } from "@/lib/bridge";
import { CoverLookups } from "@/lib/cover-lookups";
import { ReaderImages } from "@/lib/reader-images";
import type { useContinueShelf } from "@/lib/use-continue-shelf";
import { MangaCard } from "./manga-library";
import { useMangaSources, useRecentManga } from "./use-recent-manga";

export function HomeMangaContinue({
  continueShelf,
}: {
  continueShelf: ReturnType<typeof useContinueShelf>;
}) {
  const navigate = useNavigate();
  const sources = useMangaSources();
  const recent = useRecentManga(sources.data ?? [], continueShelf);
  const [images] = useState(
    () => new ReaderImages((handle) => bridge.manga.image(handle)),
  );
  const [lookups] = useState(() => new CoverLookups());
  const lease = useRef(0);
  useEffect(() => {
    const current = ++lease.current;
    return () =>
      queueMicrotask(() => {
        if (lease.current === current) {
          images.dispose();
          lookups.dispose();
        }
      });
  }, [images, lookups]);

  return (
    <AnimeCarousel
      id="home-continue-manga"
      title="Continue reading manga"
      loading={sources.isPending || recent.isPending}
      empty={
        !recent.data.entries.length ? (
          <div className="hub-empty">
            <p>
              {sources.error || recent.error
                ? "Recent manga could not be loaded."
                : "Manga you start reading appears here."}
            </p>
            {(sources.error || recent.error) && (
              <button
                type="button"
                onClick={() => {
                  if (sources.error) void sources.refetch();
                  else void recent.refetch();
                }}
              >
                Retry
              </button>
            )}
            <Link to="/manga">Browse manga</Link>
          </div>
        ) : undefined
      }
    >
      {recent.data.entries
        .slice(0, 12)
        .map(({ source, sourceName, book, progress }) => {
          const key = JSON.stringify([source, book.id]);
          return (
            <article className="hub-card" key={key}>
              <MangaCard
                book={book}
                provider={source}
                sourceName={sourceName}
                images={images}
                lookups={lookups}
                progress={progress}
                returnKey={`home-manga:${key}`}
                onRemoveContinue={() =>
                  continueShelf.remove.mutate({
                    kind: "manga",
                    source,
                    book: book.id,
                  })
                }
                removingContinue={continueShelf.remove.isPending}
                onOpen={() => {
                  const params = new URLSearchParams({
                    source,
                    bookSource: source,
                    book: book.id,
                    title: book.title.slice(0, 500),
                    read: "1",
                    resume: "1",
                  });
                  void navigate(`/manga?${params}`, {
                    state: { mangaParent: "home" },
                  });
                }}
              />
            </article>
          );
        })}
    </AnimeCarousel>
  );
}
