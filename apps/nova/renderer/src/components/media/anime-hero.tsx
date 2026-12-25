import type { ReactNode } from "react";
import type { MediaItem } from "@vestra/types";
import { useSettings } from "@/lib/queries";
import { CineHero } from "./cine-hero";

/** A title's artwork, shown the way the user's settings ask for. */
export function AnimeHero({
  item,
  label,
  size,
  children,
}: {
  item: MediaItem;
  label: string;
  size?: "large" | "medium" | "small";
  children: ReactNode;
}) {
  const { data: settings } = useSettings();
  const adult = item.isAdult === true;
  const hidden = adult && settings?.privacy.showAdultContent !== true;
  return (
    <CineHero
      label={label}
      size={size}
      backdrop={hidden ? null : item.images.backdrop}
      poster={hidden ? null : item.images.poster}
      blurred={adult && settings?.privacy.blurAdultContent !== false}
      opacity={settings?.appearance.bannerOpacity}
      position={settings?.appearance.bannerPosition}
    >
      {children}
    </CineHero>
  );
}
