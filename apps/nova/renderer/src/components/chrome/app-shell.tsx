import { AppearanceController } from "./appearance";
import { useSettings, keys } from "@/lib/queries";
import { bridge } from "@/lib/bridge";
import { UpdatePrompt } from "@/components/updates/update-prompt";
import { UpdateIndicator } from "@/components/updates/app-updates";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef } from "react";
import { Outlet, useNavigate, useLocation } from "react-router";

import { NavRail } from "@/components/chrome/nav-rail";
import { TitleBar } from "@/components/chrome/title-bar";
import { PlayerOverlay } from "@/components/player/player-overlay";
import { MediaCommand } from "@/components/media/anime-command";
import { usePlayer } from "@/lib/player-store";
import "@/styles/nova-glass.css";

const NavigationDock = lazy(() =>
  import("./navigation-dock").then(({ NavigationDock }) => ({
    default: NavigationDock,
  })),
);

/**
 * Application shell.
 *
 * Title bar across the top, rail down the left, everything else is catalogue.
 * The title bar provides Quick search on routes without a local palette.
 */
export function AppShell() {
  const { data: settings } = useSettings();
  const playing = usePlayer((state) => state.item !== null);
  const sidebar = settings?.appearance.navigationLayout === "sidebar";
  const cache = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const firstPath = useRef(location.pathname);
  const started = useRef(false);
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
    if (!settings || started.current) return;
    started.current = true;
    if (
      firstPath.current === "/" &&
      location.pathname === "/" &&
      settings.app.startupPage !== "/"
    )
      void navigate(settings.app.startupPage, { replace: true });
  }, [settings, location.pathname, navigate]);
  return (
    <div className="nova-shell relative isolate flex h-full flex-col overflow-hidden">
      {settings?.appearance.backgroundImage && (
        <img
          className="workspace-background"
          src={`vestra-media://appearance/backgroundImage?v=${encodeURIComponent(settings.appearance.backgroundImage)}`}
          alt=""
        />
      )}
      <AppearanceController />
      <TitleBar>
        {settings?.appearance.hideTopNavbar !== true && <CommandField />}
      </TitleBar>

      <div
        className="relative flex min-h-0 flex-1"
        data-floating-dock={(!sidebar && !playing) || undefined}
      >
        {sidebar && <NavRail />}
        <main className="min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
        {!sidebar && !playing && (
          <Suspense fallback={null}>
            <NavigationDock />
          </Suspense>
        )}
      </div>
      {settings?.app.showStatusBar !== false && <StatusBar />}
      <PlayerOverlay />
      <UpdatePrompt />
    </div>
  );
}

function CommandField() {
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const animeContext = ["/", "/discover", "/schedule"].includes(
    location.pathname,
  );

  if (
    ["/anime", "/manga"].includes(location.pathname) ||
    (["/films", "/series"].includes(location.pathname) &&
      params.get("view") !== "catalogue") ||
    /^\/media\/[^/]+\/(?:anime|movie|tv)\//.test(location.pathname)
  )
    return null;

  return (
    <MediaCommand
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
    <footer className="flex h-6 shrink-0 items-center gap-4 border-t rule px-3">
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
