import { useState, type ReactNode } from "react";

/**
 * The full-bleed artwork that opens a page.
 *
 * `backdrop` is wide artwork. When a title only has a poster, stretching it
 * across the window looks broken, so the poster is shown sharp at its own size
 * over a soft copy of itself.
 */
export function CineHero({
  backdrop,
  poster,
  art,
  cover,
  blurred = false,
  opacity,
  position,
  size = "large",
  children,
  label,
}: {
  backdrop?: string | null;
  poster?: string | null;
  /** Ready-made artwork, for covers that are not plain image addresses. */
  art?: ReactNode;
  /** A book cover, always shown beside the title in place of the poster. */
  cover?: ReactNode;
  blurred?: boolean;
  /** The banner opacity preference, 0 to 1. */
  opacity?: number;
  position?: string;
  size?: "large" | "medium" | "small";
  children: ReactNode;
  label: string;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const usable = (url?: string | null) =>
    url && !failed.includes(url) ? url : null;
  const wide = usable(backdrop);
  const tall = wide ? null : usable(poster);
  const image = wide ?? tall;
  // The hero shades its own edges, so the preference (0.65 by default, tuned for
  // artwork behind a flat overlay) is eased to keep that default vivid.
  const strength = opacity === undefined ? undefined : opacity ** 0.3;
  const picture = (url: string, className?: string) => (
    <img
      key={`${className}${url}`}
      className={className}
      src={url}
      alt=""
      referrerPolicy="no-referrer"
      decoding="async"
      style={
        wide
          ? {
              opacity: strength,
              objectPosition: position === "center" ? undefined : position,
            }
          : undefined
      }
      onError={() => setFailed((urls) => [...urls, url])}
    />
  );
  return (
    <>
      <section
        className="cine-hero"
        aria-label={label}
        data-art={wide ? "wide" : tall || art ? "poster" : "none"}
        data-blurred={blurred || undefined}
        data-size={size}
        data-cover={cover ? true : undefined}
      >
        <div className="cine-hero-art" aria-hidden="true">
          {image && picture(image, "cine-hero-fill")}
          {!image && art && <div className="cine-hero-fill">{art}</div>}
        </div>
        {cover ? (
          <div className="cine-hero-poster">{cover}</div>
        ) : (
          (tall || (!image && art)) && (
            <div className="cine-hero-poster" aria-hidden="true">
              {tall ? picture(tall) : art}
            </div>
          )
        )}
        <div className="cine-hero-body">{children}</div>
      </section>
      {image && (
        <div className="cine-ambient" aria-hidden="true">
          <img src={image} alt="" referrerPolicy="no-referrer" />
        </div>
      )}
    </>
  );
}

/** Long titles step down in size instead of filling the window. */
export function CineTitle({ children }: { children: string }) {
  const { length } = children;
  return (
    <h1
      className="cine-title"
      data-length={length > 64 ? "longest" : length > 34 ? "long" : undefined}
      title={length > 64 ? children : undefined}
    >
      {children}
    </h1>
  );
}
