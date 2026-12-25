import { DiscoverRoute } from "@/routes/discover";
import { ScheduleRoute } from "@/routes/schedule";
import { createQueryClient } from "@/lib/query-client";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, Suspense, lazy, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createHashRouter, RouterProvider, Navigate } from "react-router";

import { AppShell } from "@/components/chrome/app-shell";
import { BrowseRoute } from "@/routes/browse";
import { DetailRoute } from "@/routes/detail";
import { SearchRoute } from "@/routes/collections";
import { LibraryRoute } from "@/routes/library";
import { PluginsRoute } from "@/routes/plugins";
import { ExtensionsRoute } from "@/routes/extensions";
import { HomeRoute } from "@/routes/home";
import { MangaRoute } from "@/routes/manga";

import "@/styles/theme.css";
import { bridge } from "@/lib/bridge";
import { warmStartupCache } from "@/lib/startup-cache";

/**
 * Renderer entry.
 *
 * Hash routing, not browser history: the app is loaded from a `file://` URL in
 * production, where path-based routing resolves against the filesystem and
 * breaks on the first refresh.
 */

const queryClient = createQueryClient();

const SettingsRoute = lazy(() =>
  import("@/routes/system").then((module) => ({
    default: module.SettingsRoute,
  })),
);
const DownloadsRoute = lazy(() =>
  import("@/routes/downloads").then((module) => ({
    default: module.DownloadsRoute,
  })),
);

const router = createHashRouter([
  {
    path: "/",
    element: <AppShell />,
    children: [
      { index: true, element: <HomeRoute /> },
      {
        path: "downloads",
        element: (
          <Suspense
            fallback={
              <p role="status" className="p-8">
                Loading downloads…
              </p>
            }
          >
            <DownloadsRoute />
          </Suspense>
        ),
      },
      { path: "schedule", element: <ScheduleRoute /> },
      { path: "discover", element: <DiscoverRoute /> },
      {
        path: "anime",
        element: (
          <BrowseRoute
            kind="anime"
            title="Anime"
            lead="Seasonal and trending, straight from AniList."
          />
        ),
      },
      {
        path: "films",
        element: (
          <BrowseRoute
            kind="movie"
            title="Films"
            lead="Feature films, catalogued from the sources you have configured."
          />
        ),
      },
      {
        path: "series",
        element: (
          <BrowseRoute
            kind="tv"
            title="TV Shows"
            lead="Television and long-form, across every configured source."
          />
        ),
      },
      { path: "library", element: <LibraryRoute /> },
      { path: "manga", element: <MangaRoute /> },
      {
        path: "watchlist",
        element: <Navigate to="/library?list=planned" replace />,
      },
      {
        path: "history",
        element: <Navigate to="/library?list=history" replace />,
      },
      { path: "plugins", element: <PluginsRoute /> },
      { path: "extensions", element: <ExtensionsRoute /> },
      { path: "sources", element: <Navigate to="/extensions" replace /> },
      {
        path: "settings",
        element: (
          <Suspense
            fallback={
              <p role="status" className="p-8">
                Loading settings…
              </p>
            }
          >
            <SettingsRoute />
          </Suspense>
        ),
      },
      { path: "search", element: <SearchRoute /> },
      { path: "media/:source/:kind/:id", element: <DetailRoute /> },
    ],
  },
]);

const container = document.querySelector("#root");
if (!container) throw new Error("Root element is missing from index.html.");

function StartupReady({ warnings }: { warnings: number }) {
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      void bridge.startup.ready(warnings).catch(() => undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [warnings]);
  useEffect(
    () =>
      bridge.startup.onSourcesReady(() => {
        for (const key of [
          "screen-sources",
          "screen-feed",
          "anime-sources",
          "manga-sources",
          "torrent-search-plugins",
          "providers",
        ])
          void queryClient.invalidateQueries({ queryKey: [key] });
      }),
    [],
  );
  return null;
}

void warmStartupCache(queryClient).then((warnings) =>
  createRoot(container).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <StartupReady warnings={warnings} />
      </QueryClientProvider>
    </StrictMode>,
  ),
);
