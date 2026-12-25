import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";

import { bridge } from "@/lib/bridge";
import { useSettings } from "@/lib/queries";
import type { ReaderImages } from "@/lib/reader-images";
import type { MangaDiscoveryTitle } from "../../../../shared/manga";
import { CineHero, CineTitle } from "../media/cine-hero";
import { DiscoveryCover } from "./manga-discovery";

/** Manga artwork arrives through a handle rather than a plain address. */
export function useMangaImage(images: ReaderImages, handle?: string) {
  return useQuery({
    queryKey: ["manga-cover", handle],
    queryFn: () => images.load(handle!),
    enabled: !!handle,
    staleTime: Infinity,
    retry: false,
  });
}

export function MangaFeature({
  titles,
  slide,
  onSlide,
  images,
  onOpen,
  saveButton,
}: {
  titles: MangaDiscoveryTitle[];
  slide: number;
  onSlide: (index: number) => void;
  images: ReaderImages;
  onOpen: (title: MangaDiscoveryTitle) => void;
  saveButton: (title: MangaDiscoveryTitle) => ReactNode;
}) {
  const { data: settings } = useSettings();
  const index = slide % titles.length;
  const lead = titles[index]!;
  // Shares its key with the details page, so opening the title is immediate.
  const info = useQuery({
    queryKey: [
      "manga-info",
      lead.id,
      settings?.privacy.showAdultContent ?? false,
    ],
    queryFn: () => bridge.manga.details(lead.id),
    enabled: !!settings,
    staleTime: 60 * 60_000,
    retry: false,
  });
  const banner = useMangaImage(images, info.data?.banner);
  const cover = useMangaImage(images, lead.cover);
  // Waits for the wide artwork before settling for the cover.
  const waiting = info.isPending || (!!info.data?.banner && banner.isPending);
  const step = (direction: number) =>
    onSlide((index + direction + titles.length) % titles.length);
  return (
    <CineHero
      label="Featured manga"
      backdrop={banner.data}
      poster={waiting ? null : cover.data}
    >
      <div className="cine-hero-foot">
        <div className="anime-lead" aria-live="polite">
          <CineTitle>{lead.title}</CineTitle>
          {info.data?.description && (
            <p className="cine-lead cine-clamp">{info.data.description}</p>
          )}
          <div className="cine-actions">
            <button
              type="button"
              className="cine-pill manga-pill"
              data-manga-cover
              onClick={() => onOpen(lead)}
            >
              View chapters
            </button>
            {saveButton(lead)}
          </div>
        </div>
        {titles.length > 1 && (
          <div
            className="anime-switcher"
            role="group"
            aria-label="Featured titles"
            onKeyDown={(event) => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
                return;
              event.preventDefault();
              step(event.key === "ArrowRight" ? 1 : -1);
            }}
          >
            {titles.map((title, position) => (
              <button
                key={title.id}
                type="button"
                aria-label={`Show ${title.title}`}
                title={title.title}
                aria-current={position === index ? "true" : undefined}
                onClick={() => onSlide(position)}
              >
                <DiscoveryCover
                  title={title.title}
                  handle={title.cover}
                  images={images}
                  onIssue={() => undefined}
                />
              </button>
            ))}
          </div>
        )}
      </div>
    </CineHero>
  );
}
