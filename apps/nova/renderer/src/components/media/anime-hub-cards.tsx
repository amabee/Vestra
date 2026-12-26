import { useSettings } from "@/lib/queries";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Film } from "lucide-react";
import type { MediaItem } from "@vestra/types";
import { animeDetailsHref } from "@/lib/title-links";

export function animeDetailLink(item: MediaItem, provider: string) {
  return animeDetailsHref(item, provider);
}
/** Opens a title with its source picker ready. */
export const chooseSourceLink = (href: string) =>
  `${href}${href.includes("?") ? "&" : "?"}chooseSource=1`;
export function AnimePoster({
  item,
  eager = false,
  landscape = false,
}: {
  item: MediaItem;
  eager?: boolean;
  landscape?: boolean;
}) {
  const { data: settings } = useSettings();
  const adult = item.isAdult === true;
  const [failed, setFailed] = useState<string[]>([]);
  const image = [
    landscape ? item.images.backdrop : null,
    item.images.poster,
  ].find((url) => url && !failed.includes(url));
  return image && (!adult || settings?.privacy.showAdultContent === true) ? (
    <img
      style={
        adult && settings?.privacy.blurAdultContent !== false
          ? { filter: "blur(18px)" }
          : undefined
      }
      src={image}
      data-backdrop={(landscape && image === item.images.backdrop) || undefined}
      alt=""
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed((urls) => [...urls, image])}
    />
  ) : (
    <span className="hub-poster-fallback">
      <Film aria-hidden="true" />
      <span>Artwork unavailable</span>
    </span>
  );
}
export function AnimeCarousel({
  id,
  title,
  children,
  empty,
  trailing,
  loading = false,
}: {
  id: string;
  title: string;
  /** A link shown at the end of the heading. */
  trailing?: ReactNode;
  children: ReactNode;
  empty?: ReactNode;
  loading?: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: false });
  const measure = () => {
    const el = rail.current;
    if (el)
      setEdges({
        start: el.scrollLeft <= 2,
        end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2,
      });
  };
  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    measure();
    return () => observer.disconnect();
  }, [children, loading]);
  const move = (direction: number) =>
    rail.current?.scrollBy({
      left: direction * (rail.current.clientWidth * 0.85),
      behavior:
        document.documentElement.dataset.motion === "reduced" ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
    });
  return (
    <section className="hub-shelf" aria-labelledby={`${id}-heading`}>
      <div className="hub-section-heading">
        <h2 id={`${id}-heading`}>{title}</h2>
        {trailing}
        {!loading && !empty && !(edges.start && edges.end) && (
          <div className="hub-carousel-controls">
            <button
              aria-label={`Previous ${title}`}
              disabled={edges.start}
              onClick={() => move(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              aria-label={`Next ${title}`}
              disabled={edges.end}
              onClick={() => move(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      {loading ? (
        <div
          className="hub-carousel"
          role="status"
          aria-label={`Loading ${title}`}
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="hub-card-skeleton" />
          ))}
        </div>
      ) : (
        (empty ?? (
          <div
            className="hub-carousel"
            ref={rail}
            data-screen-shelf={id}
            onScroll={measure}
            tabIndex={0}
            aria-label={title}
          >
            {children}
          </div>
        ))
      )}
    </section>
  );
}
