import { AppearanceController } from "./appearance";
import { useSettings, keys } from "@/lib/queries";
import { bridge } from "@/lib/bridge";
import { UpdatePrompt } from "@/components/updates/update-prompt";
import { UpdateIndicator } from "@/components/updates/app-updates";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  Navigate,
  Outlet,
  useNavigate,
  useLocation,
  useNavigationType,
} from "react-router";
import { Search } from "lucide-react";

import { useFirstRun } from "@/components/first-run/use-setup";
import { TopBar } from "@/components/chrome/top-bar";
import { PlayerOverlay } from "@/components/player/player-overlay";
import { MediaCommand } from "@/components/media/anime-command";
import "@/styles/nova-glass.css";
import "@/styles/cinema.css";

/**
 * Application shell.
 *
 * One bar across the top, then the page. Pages that open with artwork render a
 * `.cine-hero`; the bar then floats over it until the page is scrolled.
 */
export function AppShell() {
  const { data: settings } = useSettings();
  const firstRun = useFirstRun();
  const cache = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const firstPath = useRef(location.pathname);
  const started = useRef(false);
  const shell = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const navigation = useNavigationType();
  const measureScroll = () => {
    if (shell.current && main.current)
      shell.current.dataset.scrolled = String(main.current.scrollTop > 24);
  };
  // A new page starts at its top. Back and Forward restore their own position.
  useLayoutEffect(() => {
    if (navigation === "PUSH" && main.current) main.current.scrollTop = 0;
    measureScroll();
  }, [location.pathname]);
  useEffect(
    () =>
      bridge.anilistAccount.onChanged((value) => {
        cache.setQueryData(["anilist-account"], value);
        void cache.invalidateQueries({ queryKey: ["watchlist"] });
        void cache.invalidateQueries({ queryKey: ["manga-bookmarks"] });
        void cache.invalidateQueries({ queryKey: ["anilist-lists"] });
      }),
    [cache],
  );
  useEffect(
    () =>
      bridge.settings.onChanged?.((value) =>
        cache.setQueryData(keys.settings, value),
      ),
    [cache],
  );
  useEffect(() => {
    if (!settings || firstRun || started.current) return;
    started.current = true;
    if (
      firstPath.current === "/" &&
      location.pathname === "/" &&
      settings.app.startupPage !== "/"
    )
      void navigate(settings.app.startupPage, { replace: true });
  }, [settings, firstRun, location.pathname, navigate]);
  if (firstRun === "checking") return null;
  if (firstRun) return <Navigate to="/welcome" replace />;
  return (
    <div
      ref={shell}
      className="nova-shell relative isolate flex h-full flex-col overflow-hidden"
    >
      {settings?.appearance.backgroundImage && (
        <img
          className="workspace-background"
          src={`vestra-media://appearance/backgroundImage?v=${encodeURIComponent(settings.appearance.backgroundImage)}`}
          alt=""
        />
      )}
      <AppearanceController />
      <TopBar
        search={
          settings?.appearance.hideTopNavbar !== true ? <SearchButton /> : null
        }
      />

      <main
        ref={main}
        className="min-h-0 min-w-0 flex-1 overflow-y-auto"
        onScroll={measureScroll}
      >
        <Outlet />
      </main>

      {settings?.app.showStatusBar !== false && <StatusBar />}
      <PlayerOverlay />
      <UpdatePrompt />
    </div>
  );
}

function SearchButton() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const animeContext =
    ["/", "/discover", "/schedule"].includes(location.pathname) ||
    /^\/media\/[^/]+\/anime\//.test(location.pathname);

  // These pages own a search palette (and its Ctrl K shortcut) that knows the
  // titles on screen, so the button opens that one instead of a second copy.
  if (
    ["/anime", "/discover", "/schedule", "/manga"].includes(
      location.pathname,
    ) ||
    (["/films", "/series"].includes(location.pathname) &&
      params.get("view") !== "catalogue") ||
    /^\/media\/[^/]+\/(?:movie|tv)\//.test(location.pathname)
  )
    return (
      <button
        type="button"
        className="cine-top-icon"
        aria-label="Search"
        title="Search"
        onClick={() => {
          const local = document.querySelector<HTMLButtonElement>(
            "main .anime-quick-search",
          );
          if (local) local.click();
          else void navigate("/search");
        }}
      >
        <Search size={20} strokeWidth={1.7} aria-hidden="true" />
      </button>
    );

  return (
    <MediaCommand
      compact
      kind={animeContext ? "anime" : "catalogue"}
      onSearch={(query) => {
        const search = new URLSearchParams({ q: query });
        const source = params.get("source");
        if (animeContext && source) search.set("source", source);
        void navigate(`${animeContext ? "/anime" : "/search"}?${search}`);
      }}
    />
  );
}

/**
 * Status bar.
 *
 * Borrowed from editors rather than media apps. It keeps provider health and
 * library size permanently visible instead of hiding them in a settings page,
 * which suits a user who actually cares whether TMDb is reachable.
 */
function StatusBar() {
  const { data } = useQuery({
    queryKey: ["diagnostics"],
    queryFn: async () => {
      const { bridge } = await import("@/lib/bridge");
      return bridge.app.diagnostics();
    },
    staleTime: 60_000,
  });

  const ready =
    data?.providers.filter((provider) => provider.available).length ?? 0;
  const total = data?.providers.length ?? 0;

  return (
    <footer className="cine-status">
      <span className="meta">
        {total > 0 ? `${ready}/${total} sources` : "connecting"}
      </span>
      <span className="meta">{data?.counts.localFiles ?? 0} files indexed</span>
      <span className="meta">{data?.counts.watchlist ?? 0} on watchlist</span>
      <div className="flex-1" />
      <UpdateIndicator />
      {data?.extensions.length ? (
        <span className="meta">{data.extensions.length} extensions</span>
      ) : null}
    </footer>
  );
}
