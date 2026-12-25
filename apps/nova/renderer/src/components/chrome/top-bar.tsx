import { useEffect, useRef, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Link, useLocation } from "react-router";

import { bridge } from "@/lib/bridge";
import { preloadDestination } from "@/lib/navigation-preload";
import { useSettings } from "@/lib/queries";
import { ProfileMenu } from "./profile-menu";

/**
 * Window chrome and main navigation in one bar.
 *
 * The window is frameless, so this replaces the OS title bar. On pages that
 * open with artwork it floats over the picture; everywhere else it takes its
 * own row. Empty space in the bar drags the window.
 */

const DESTINATIONS = [
  { to: "/", label: "Home", owns: /^\/$/ },
  {
    to: "/anime",
    label: "Anime",
    owns: /^\/(anime|discover|schedule)\b|^\/media\/[^/]+\/anime\//,
  },
  { to: "/manga", label: "Manga", owns: /^\/manga\b/ },
  { to: "/films", label: "Films", owns: /^\/films\b|^\/media\/[^/]+\/movie\// },
  {
    to: "/series",
    label: "TV shows",
    owns: /^\/series\b|^\/media\/[^/]+\/tv\//,
  },
  {
    to: "/library",
    label: "Library",
    owns: /^\/library\b/,
  },
] as const;

const SECONDARY = [
  { to: "/discover", label: "Discover anime" },
  { to: "/schedule", label: "Schedule" },
  { to: "/library?list=planned", label: "Planned" },
  { to: "/library?list=history", label: "History" },
  { to: "/plugins", label: "Plugins" },
  { to: "/extensions", label: "Extensions" },
  { to: "/settings", label: "Settings" },
] as const;

export function TopBar({ search }: { search?: ReactNode }) {
  const { data: settings } = useSettings();
  const { pathname } = useLocation();
  const unpinned: readonly string[] =
    settings?.appearance.unpinnedMenuItems ?? [];
  const pinned = DESTINATIONS.filter((item) => !unpinned.includes(item.to));
  const moved = [
    ...DESTINATIONS.filter((item) => unpinned.includes(item.to)),
    ...(unpinned.includes("/downloads")
      ? [{ to: "/downloads", label: "Downloads" }]
      : []),
  ];
  return (
    <header className="cine-top drag-region">
      <span className="cine-wordmark">Vestra</span>
      <nav className="cine-nav" aria-label="Main navigation">
        {pinned.map((item) => (
          <NavigationLink
            key={item.to}
            to={item.to}
            active={item.owns.test(pathname)}
          >
            {item.label}
          </NavigationLink>
        ))}
      </nav>
      <div className="cine-top-actions no-drag">
        {search}
        {!unpinned.includes("/downloads") && (
          <NavigationLink
            to="/downloads"
            active={pathname === "/downloads"}
            label="Downloads"
            className="cine-top-icon"
          >
            <Download size={20} strokeWidth={1.7} aria-hidden="true" />
          </NavigationLink>
        )}
        <ProfileMenu links={[...moved, ...SECONDARY]} />
      </div>
      <WindowControls />
    </header>
  );
}

function NavigationLink({
  to,
  active,
  label,
  className,
  children,
}: {
  to: string;
  active: boolean;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const { data: settings } = useSettings();
  const mode = settings?.appearance.navigationPreloading ?? "intent";
  const anchor = useRef<HTMLAnchorElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  const preload = () => {
    void preloadDestination(to).catch(() => undefined);
  };
  useEffect(() => {
    if (mode !== "viewport" || !anchor.current) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        preload();
        observer.disconnect();
      }
    });
    observer.observe(anchor.current);
    return () => observer.disconnect();
  }, [mode, to]);
  useEffect(() => cancel, [mode]);
  return (
    <Link
      ref={anchor}
      to={to}
      className={`no-drag ${className ?? ""}`}
      aria-current={active ? "page" : undefined}
      aria-label={label}
      title={label}
      onMouseEnter={() => {
        if (mode === "intent" || mode === "faster-intent")
          timer.current = setTimeout(preload, mode === "intent" ? 180 : 40);
      }}
      onMouseLeave={cancel}
      onFocus={() => {
        if (mode !== "disabled") preload();
      }}
      onBlur={cancel}
    >
      {children}
    </Link>
  );
}

function WindowControls() {
  return (
    <div className="cine-window no-drag">
      <button
        type="button"
        aria-label="Minimise"
        title="Minimise"
        onClick={() => void bridge.window.minimize()}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M0 5h10" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Maximise or restore"
        title="Maximise or restore"
        onClick={() => void bridge.window.toggleMaximize()}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="M.5.5h9v9h-9z" />
        </svg>
      </button>
      <button
        type="button"
        className="cine-window-close"
        aria-label="Close"
        title="Close"
        onClick={() => void bridge.window.close()}
      >
        <svg viewBox="0 0 10 10" aria-hidden="true">
          <path d="m0 0 10 10M10 0 0 10" />
        </svg>
      </button>
    </div>
  );
}
