import { useQuery } from "@tanstack/react-query";
import { Check, FolderOpen } from "lucide-react";
import { useState } from "react";
import moonlit from "../../resources/startup/moonlit-character.webp";
import pagoda from "../../resources/startup/pagoda.webp";
import { bridge } from "@/lib/bridge";
import type { Want } from "./suggest";

const WANTS: { id: Want; title: string; detail: string }[] = [
  { id: "anime", title: "Anime", detail: "With dates for new episodes" },
  { id: "manga", title: "Manga", detail: "Chapters that remember your page" },
  { id: "screen", title: "Films and TV", detail: "Live action and animation" },
  { id: "files", title: "My own files", detail: "Videos on this computer" },
];

/**
 * Artwork from the catalogues. Vestra's own pictures stand in without it.
 *
 * Adventure, because the most popular title of the day can be a gory one, and
 * this is the first thing anyone sees.
 */
function useArt() {
  const poster = (format: string) => async () => {
    const page = await bridge.anime.explore({
      genre: "Adventure",
      year: null,
      status: "",
      format,
      season: "",
      search: "",
    });
    return (
      page.sections
        .flatMap((section) => section.items)
        .find(({ item }) => item.isAdult !== true && item.images.poster)?.item
        .images.poster ?? null
    );
  };
  const options = { retry: false, staleTime: Infinity };
  const anime = useQuery({
    queryKey: ["first-run", "art", "anime"],
    queryFn: poster("TV"),
    ...options,
  });
  const screen = useQuery({
    queryKey: ["first-run", "art", "screen"],
    queryFn: poster("MOVIE"),
    ...options,
  });
  const manga = useQuery({
    queryKey: ["first-run", "art", "manga"],
    queryFn: async () => {
      const page = await bridge.manga.discover({
        sort: "popular",
        origin: "all",
        genre: "Adventure",
        status: "all",
        page: 1,
      });
      const first = page.items[0];
      return first?.cover ? bridge.manga.image(first.cover) : null;
    },
    ...options,
  });
  return { anime: anime.data, manga: manga.data, screen: screen.data };
}

const OWN_ART = { anime: moonlit, manga: pagoda, screen: pagoda };

function Art({ src, own }: { src?: string | null; own: string }) {
  const [broken, setBroken] = useState<string>();
  return (
    <img
      src={src && broken !== src ? src : own}
      alt=""
      onError={() => setBroken(src ?? undefined)}
    />
  );
}

export function WantStep({
  wants,
  onToggle,
}: {
  wants: readonly Want[];
  onToggle: (want: Want) => void;
}) {
  const art = useArt();
  return (
    <div
      className="setup-wants"
      role="group"
      aria-label="What you will watch and read"
    >
      {WANTS.map(({ id, title, detail }) => {
        const on = wants.includes(id);
        return (
          <button
            key={id}
            type="button"
            className="setup-want"
            aria-pressed={on}
            onClick={() => onToggle(id)}
          >
            {id === "files" ? (
              <FolderOpen className="setup-want-icon" aria-hidden="true" />
            ) : (
              <Art src={art[id]} own={OWN_ART[id]} />
            )}
            <span className="setup-tick">
              {on && <Check size={18} strokeWidth={3} aria-hidden="true" />}
            </span>
            <span className="setup-want-name">
              <strong>{title}</strong>
              <span>{detail}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
