import { useEffect, useRef, useState } from "react";
import {
  Activity,
  Download,
  FolderOpen,
  History,
  LayoutGrid,
  Palette,
  Play,
  RefreshCw,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
} from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useSearchParams } from "react-router";
import type { Settings } from "@vestra/types";
import { AniListConnection } from "@/components/settings/anilist-connection";
import {
  SelectRow,
  SettingsGroup,
  TextRow,
  ToggleRow,
} from "@/components/settings/controls";
import { MediaFolders } from "@/components/settings/media-folders";
import {
  AppearancePreferences,
  BrowsingPreferences,
  GeneralPreferences,
  LibraryPreferences,
  PlaybackPreferences,
} from "@/components/settings/preferences";
import {
  SettingsGroupContext,
  SettingsSearchContext,
} from "@/components/settings/search";
import {
  PlaybackDiagnosticsPanel,
  SourceHealthPanel,
} from "@/components/settings/source-health";
import { TmdbConnection } from "@/components/settings/tmdb-connection";
import {
  LstConnection,
  TorrentClawConnection,
  TorrentConnection,
} from "@/components/settings/torrent-connection";
import { AppUpdatesPanel } from "@/components/updates/app-updates";
import { bridge, type SettingsPatch } from "@/lib/bridge";
import { keys, useSettings } from "@/lib/queries";
import { BackupsPanel } from "@/components/settings/backups";
import "@/styles/controls.css";
import "./settings.css";

const SECTIONS = [
  { id: "app", label: "General", icon: SlidersHorizontal },
  { id: "interface", label: "Appearance", icon: Palette },
  { id: "browsing", label: "Browsing", icon: LayoutGrid },
  { id: "playback", label: "Playback", icon: Play },
  { id: "library", label: "Library", icon: FolderOpen },
  { id: "connections", label: "Accounts", icon: UserRound },
  { id: "backups", label: "Backups", icon: History },
  { id: "torrents", label: "Torrents", icon: Download },
  { id: "diagnostics", label: "Diagnostics", icon: Activity },
  { id: "updates", label: "Updates", icon: RefreshCw },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
type PanelProps = {
  settings: Settings;
  update: (patch: SettingsPatch) => void;
};

function SectionPanels({ id, ...props }: PanelProps & { id: SectionId }) {
  switch (id) {
    case "app":
      return <GeneralPreferences {...props} />;
    case "interface":
      return <AppearancePreferences {...props} />;
    case "browsing":
      return <BrowsingPreferences {...props} />;
    case "playback":
      return <PlaybackPreferences {...props} />;
    case "library":
      return (
        <>
          <MediaFolders />
          <LibraryPreferences {...props} />
        </>
      );
    case "connections":
      return (
        <>
          <AniListConnection {...props} />
          <TmdbConnection />
        </>
      );
    case "backups":
      return <BackupsPanel {...props} />;
    case "torrents":
      return (
        <>
          <TransferPreferences {...props} />
          <TorrentConnection />
          <LstConnection />
          <TorrentClawConnection />
        </>
      );
    case "diagnostics":
      return (
        <>
          <SourceHealthPanel />
          <PlaybackDiagnosticsPanel />
        </>
      );
    case "updates":
      return <AppUpdatesPanel />;
  }
}

/** One level deep, the way the settings service merges a change. */
function merged(settings: Settings, patch: SettingsPatch): Settings {
  const next: Record<string, unknown> = { ...settings };
  for (const [key, value] of Object.entries(patch))
    next[key] = { ...(next[key] as object), ...(value as object) };
  return next as Settings;
}

export function SettingsRoute() {
  const { data: settings, error, isPending } = useSettings();
  const cache = useQueryClient();
  const location = useLocation();
  const [params] = useSearchParams();
  const [search, setSearch] = useState("");
  const query = search.trim();
  const wanted =
    location.hash === "#app-updates" ? "updates" : params.get("section");
  const active =
    SECTIONS.find((section) => section.id === wanted) ?? SECTIONS[1];
  const save = useMutation({
    mutationKey: ["save-settings"],
    mutationFn: bridge.settings.patch,
    // Shown at once, so switches never lag or lock while the file is written.
    onMutate: (patch) => {
      cache.setQueryData<Settings>(
        keys.settings,
        (current) => current && merged(current, patch),
      );
    },
    onSuccess: (value) => {
      // An earlier reply must not undo a change that is still being saved.
      if (cache.isMutating({ mutationKey: ["save-settings"] }) === 1)
        cache.setQueryData(keys.settings, value);
    },
    onError: () => cache.invalidateQueries({ queryKey: keys.settings }),
  });
  const update = (patch: SettingsPatch) => save.mutate(patch);
  const shown = query ? SECTIONS : [active];
  // Quick search opens the page at one setting.
  const setting = params.get("setting");
  const content = useRef<HTMLDivElement>(null);
  const loaded = !!settings;
  useEffect(() => {
    if (!setting || !loaded) return;
    const label = [
      ...(content.current?.querySelectorAll(".ui-label") ?? []),
    ].find((node) => node.textContent === setting);
    const row = label?.closest<HTMLElement>(".settings-row");
    if (!row) return;
    row.scrollIntoView({ block: "center" });
    row.dataset.found = "true";
    row
      .querySelector<HTMLElement>("input, select, button, a")
      ?.focus({ preventScroll: true });
    return () => void delete row.dataset.found;
  }, [setting, loaded, location.key]);

  return (
    <div className="cine-page cine-controls settings-page">
      <header className="cine-heading settings-heading">
        <h1>Settings</h1>
        <span role="status" className="settings-saved">
          {save.isPending ? "Saving…" : save.isSuccess ? "Saved" : ""}
        </span>
        <div className="ui-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search settings"
            placeholder="Search settings"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSearch("");
            }}
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={(event) => {
                setSearch("");
                event.currentTarget.parentElement
                  ?.querySelector("input")
                  ?.focus();
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </header>
      <div className="settings-workspace">
        <nav aria-label="Settings sections" className="settings-nav">
          {SECTIONS.map((section) => (
            <Link
              key={section.id}
              to={`/settings?section=${section.id}`}
              aria-current={
                !query && active.id === section.id ? "page" : undefined
              }
              onClick={(event) => {
                setSearch("");
                save.reset();
                event.currentTarget.closest("main")?.scrollTo({ top: 0 });
              }}
            >
              <section.icon size={18} strokeWidth={1.8} aria-hidden="true" />
              {section.label}
            </Link>
          ))}
        </nav>
        <div
          ref={content}
          className="settings-content"
          data-searching={!!query}
          key={query ? "search" : active.id}
        >
          {save.error && (
            <p role="alert" className="cine-notice settings-failed">
              Your change could not be saved. Please try again.
            </p>
          )}
          {isPending && (
            <div role="status" className="settings-loading">
              <span className="sr-only">Loading settings…</span>
              <i />
              <i />
            </div>
          )}
          {error && !settings && (
            <p role="alert" className="cine-notice">
              Could not load settings.
              <button
                type="button"
                className="cine-link"
                onClick={() =>
                  void cache.invalidateQueries({ queryKey: keys.settings })
                }
              >
                Try again
              </button>
            </p>
          )}
          {settings && (
            <SettingsSearchContext.Provider value={search}>
              {shown.map((section) => (
                <div key={section.id} className="settings-section">
                  <h2>{section.label}</h2>
                  <SettingsGroupContext.Provider value={section.label}>
                    <SectionPanels
                      id={section.id}
                      settings={settings}
                      update={update}
                    />
                  </SettingsGroupContext.Provider>
                </div>
              ))}
              {query && (
                <div className="settings-none" role="status">
                  <h2>No settings match “{query}”</h2>
                  <p>Try a shorter word, like “banner” or “skip”.</p>
                </div>
              )}
            </SettingsSearchContext.Provider>
          )}
        </div>
      </div>
    </div>
  );
}

function TransferPreferences({ settings, update }: PanelProps) {
  const { downloads } = settings;
  return (
    <SettingsGroup title="Transfers">
      <ToggleRow
        label="Enable qBittorrent"
        description="Connects the Downloads page to your own torrent client."
        checked={downloads.qbittorrentEnabled}
        change={(qbittorrentEnabled) =>
          update({ downloads: { qbittorrentEnabled } })
        }
      />
      <TextRow
        label="Download category"
        description="Vestra only lists and controls transfers in this category."
        value={downloads.category}
        change={(category) => update({ downloads: { category } })}
      />
      <SelectRow
        label="Refresh transfers"
        description="How often the list updates while Downloads is open."
        value={downloads.pollIntervalMs}
        options={[3000, 5000, 10000, 30000].map(
          (ms) => [ms, `Every ${ms / 1000} seconds`] as const,
        )}
        change={(pollIntervalMs) => update({ downloads: { pollIntervalMs } })}
      />
    </SettingsGroup>
  );
}
