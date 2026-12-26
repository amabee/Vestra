import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ACCENT_PRESETS,
  DEFAULT_SETTINGS,
  scannerConfigSchema,
  type Settings,
  type SettingsPatch,
} from "@vestra/types";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import { keys, useDiagnostics } from "@/lib/queries";
import {
  ChoiceRow,
  ColorRow,
  PercentRow,
  SelectRow,
  SettingRow,
  SettingsBlock,
  SettingsGroup,
  ToggleRow,
} from "./controls";

type Props = { settings: Settings; update: (patch: SettingsPatch) => void };
type Appearance = Settings["appearance"];

const title = (value: string) => value[0]!.toUpperCase() + value.slice(1);

export function AppearancePreferences({ settings, update }: Props) {
  const value = settings.appearance;
  const set = (patch: Partial<Appearance>) => update({ appearance: patch });
  const accent = value.customizeAccent
    ? value.customAccent
      ? null
      : value.accent
    : "vestra";
  return (
    <>
      <SettingsGroup title="Theme and color">
        <SettingRow
          label="Theme"
          description="System follows your computer."
          wide
        >
          <div className="settings-themes" role="group" aria-label="Theme">
            {(["dark", "light", "system"] as const).map((theme) => (
              <button
                key={theme}
                type="button"
                aria-pressed={value.theme === theme}
                onClick={() => set({ theme })}
              >
                <span
                  className="settings-theme-art"
                  data-look={theme}
                  aria-hidden="true"
                >
                  <i />
                  <i />
                  <i />
                </span>
                {title(theme)}
              </button>
            ))}
          </div>
        </SettingRow>
        <SettingRow
          label="Accent color"
          description="Used for buttons, switches and progress."
        >
          <div
            className="settings-swatches"
            role="group"
            aria-label="Accent color"
          >
            {ACCENT_PRESETS.map((preset) => {
              const name = preset === "vestra" ? "Neutral" : title(preset);
              return (
                <button
                  key={preset}
                  type="button"
                  data-swatch={preset}
                  aria-label={name}
                  title={name}
                  aria-pressed={accent === preset}
                  onClick={() =>
                    set({
                      customizeAccent: true,
                      accent: preset,
                      customAccent: null,
                    })
                  }
                />
              );
            })}
          </div>
        </SettingRow>
        <ColorRow
          label="Custom accent color"
          description="Replaces the choice above. Its brightness adapts to stay readable."
          value={value.customizeAccent ? value.customAccent : null}
          fallback="#e96545"
          change={(customAccent) =>
            set({ customAccent, customizeAccent: true })
          }
          reset={() => set({ customAccent: null, customizeAccent: false })}
        />
        <ColorRow
          label="Background color"
          value={value.backgroundColor}
          fallback={
            document.documentElement.dataset.colorMode === "light"
              ? "#f8f5f0"
              : "#131615"
          }
          change={(backgroundColor) => set({ backgroundColor })}
          reset={() => set({ backgroundColor: null })}
        />
      </SettingsGroup>
      <SettingsGroup title="Reading and motion">
        <ChoiceRow
          label="Text size"
          value={value.textScale}
          options={[
            ["small", "Small"],
            ["default", "Default"],
            ["large", "Large"],
          ]}
          change={(textScale) => set({ textScale })}
        />
        <ToggleRow
          label="Reduce motion"
          description="Keeps transitions and loading animations minimal."
          checked={value.reducedMotion}
          change={(reducedMotion) => set({ reducedMotion })}
        />
        <ToggleRow
          label="Glass effects"
          description="Blurred surfaces behind the menu and floating controls."
          checked={value.glassEffects}
          change={(glassEffects) => set({ glassEffects })}
        />
        <ToggleRow
          label="Media card glassy background"
          description="Puts each anime poster on a glass card. Needs glass effects."
          checked={value.mediaCardGlass}
          disabled={!value.glassEffects}
          change={(mediaCardGlass) => set({ mediaCardGlass })}
        />
      </SettingsGroup>
      <SettingsGroup title="Background image">
        <ImageRow
          label="Background image"
          description="Shown softly behind every page."
          kind="backgroundImage"
          path={value.backgroundImage}
          change={(backgroundImage) => set({ backgroundImage })}
        />
        <PercentRow
          label="Background image opacity"
          value={value.backgroundOpacity}
          change={(backgroundOpacity) => set({ backgroundOpacity })}
        />
      </SettingsGroup>
      <div className="settings-foot">
        <p>
          Puts every look and layout setting back, including Browsing and the
          top menu.
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => update({ appearance: DEFAULT_SETTINGS.appearance })}
        >
          Reset appearance
        </button>
      </div>
    </>
  );
}

function ImageRow({
  label,
  description,
  kind,
  path,
  change,
}: {
  label: string;
  description?: string;
  kind: "backgroundImage" | "bannerImage";
  path: string;
  change: (path: string) => void;
}) {
  const pick = useMutation({
    mutationFn: bridge.settings.pickImage,
    onSuccess: (next) => {
      if (next) change(next);
    },
  });
  return (
    <SettingRow
      label={label}
      description={path ? path.split(/[\\/]/).pop() : description}
    >
      <div className="settings-image">
        {path && (
          <img
            key={path}
            src={`vestra-media://appearance/${kind}?v=${encodeURIComponent(path)}`}
            alt=""
            title={path}
            onError={(event) => (event.currentTarget.hidden = true)}
          />
        )}
        <button
          type="button"
          className="btn"
          disabled={pick.isPending}
          onClick={() => pick.mutate()}
        >
          {path ? "Change" : "Choose image"}
        </button>
        {path && (
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={`Remove ${label.toLowerCase()}`}
            onClick={() => change("")}
          >
            Remove
          </button>
        )}
        {pick.error && (
          <span role="alert" className="ui-error">
            Could not open that image.
          </span>
        )}
      </div>
    </SettingRow>
  );
}

export function BrowsingPreferences({ settings, update }: Props) {
  const value = settings.appearance;
  const set = (patch: Partial<Appearance>) => update({ appearance: patch });
  const privacy = settings.privacy;
  const setPrivacy = (patch: Partial<Settings["privacy"]>) =>
    update({ privacy: patch });
  return (
    <>
      <SettingsGroup title="Home">
        <ChoiceRow
          label="Home banner"
          description="Featured titles, your own picture, or no banner."
          value={value.homeBanner}
          options={[
            ["dynamic", "Featured"],
            ["custom", "Picture"],
            ["none", "None"],
          ]}
          change={(homeBanner) => set({ homeBanner })}
        />
        {value.homeBanner === "custom" && (
          <ImageRow
            label="Banner image"
            description="Choose the picture to show on Home."
            kind="bannerImage"
            path={value.bannerImage}
            change={(bannerImage) => set({ bannerImage })}
          />
        )}
      </SettingsGroup>
      <SettingsGroup title="Title pages">
        <SelectRow
          label="Banner artwork"
          value={value.mediaBannerAppearance}
          options={[
            ["default", "Always show"],
            ["blur-available", "Blur wide artwork"],
            ["dim-unavailable", "Dim when only a poster"],
            ["hide-unavailable", "Hide when only a poster"],
            ["dim", "Always dim"],
            ["blur", "Always blur"],
            ["hide", "Always hide"],
          ]}
          change={(mediaBannerAppearance) => set({ mediaBannerAppearance })}
        />
        <ChoiceRow
          label="Banner size"
          value={value.mediaBannerSize}
          options={[
            ["small", "Small"],
            ["medium", "Medium"],
            ["large", "Large"],
          ]}
          change={(mediaBannerSize) => set({ mediaBannerSize })}
        />
        <ChoiceRow
          label="Banner position"
          description="Which part of the artwork stays in view."
          value={value.bannerPosition}
          options={[
            ["top", "Top"],
            ["center", "Center"],
            ["bottom", "Bottom"],
          ]}
          change={(bannerPosition) => set({ bannerPosition })}
        />
        <PercentRow
          label="Banner opacity"
          description="Also applies to the Home banner."
          value={value.bannerOpacity}
          change={(bannerOpacity) => set({ bannerOpacity })}
        />
        <ToggleRow
          label="Media screen blurred background"
          description="Carries the title's artwork down the whole page. Needs glass effects."
          checked={value.mediaBlurredBackground}
          disabled={!value.glassEffects}
          change={(mediaBlurredBackground) => set({ mediaBlurredBackground })}
        />
      </SettingsGroup>
      <SettingsGroup title="Episodes">
        <ToggleRow
          label="Episode pictures"
          checked={value.episodeCards}
          change={(episodeCards) => set({ episodeCards })}
        />
        <ToggleRow
          label="Smaller episode cards"
          checked={value.smallerEpisodeCards}
          change={(smallerEpisodeCards) => set({ smallerEpisodeCards })}
        />
        <ToggleRow
          label="Hide episode summaries"
          checked={value.hideEpisodeSummary}
          change={(hideEpisodeSummary) => set({ hideEpisodeSummary })}
        />
        <ToggleRow
          label="Hide episode file names"
          checked={value.hideEpisodeFilename}
          change={(hideEpisodeFilename) => set({ hideEpisodeFilename })}
        />
      </SettingsGroup>
      <SettingsGroup title="Scores, spoilers and adult content">
        <ToggleRow
          label="Hide anime spoilers"
          description="Hides episode artwork, titles and summaries, and folds series synopses."
          checked={privacy.hideAnimeSpoilers}
          change={(hideAnimeSpoilers) => setPrivacy({ hideAnimeSpoilers })}
        />
        <ToggleRow
          label="Hide audience scores"
          checked={privacy.hideAudienceScores}
          change={(hideAudienceScores) => setPrivacy({ hideAudienceScores })}
        />
        <ToggleRow
          label="Enable adult content"
          description="Includes 18+ titles in anime search and discovery. Sources may filter on their own."
          checked={privacy.showAdultContent}
          change={(showAdultContent) => setPrivacy({ showAdultContent })}
        />
        <ToggleRow
          label="Blur adult content"
          description="Blurs the artwork of 18+ titles."
          checked={privacy.blurAdultContent}
          disabled={!privacy.showAdultContent}
          change={(blurAdultContent) => setPrivacy({ blurAdultContent })}
        />
      </SettingsGroup>
      <SettingsGroup title="Lists and cards">
        <SelectRow
          label="Continue Watching order"
          value={value.continueWatchingSort}
          options={[
            ["updated", "Last watched"],
            ["alphabetical", "A to Z"],
          ]}
          change={(continueWatchingSort) => set({ continueWatchingSort })}
        />
        <SelectRow
          label="Anime library order"
          value={value.animeLibrarySort}
          options={[
            ["added", "Recently added"],
            ["alphabetical", "A to Z"],
            ["release", "Release date"],
          ]}
          change={(animeLibrarySort) => set({ animeLibrarySort })}
        />
        <SelectRow
          label="Manga library order"
          value={value.mangaLibrarySort}
          options={[
            ["updated", "Recently saved"],
            ["alphabetical", "A to Z"],
          ]}
          change={(mangaLibrarySort) => set({ mangaLibrarySort })}
        />
        <ToggleRow
          label="Anime card unwatched count"
          description="Compares available episodes with the ones you finished."
          checked={privacy.animeUnwatchedCount}
          change={(animeUnwatchedCount) => setPrivacy({ animeUnwatchedCount })}
        />
        <ToggleRow
          label="Manga card unread count"
          description="Open a manga once to load its chapters."
          checked={privacy.mangaUnreadCount}
          change={(mangaUnreadCount) => setPrivacy({ mangaUnreadCount })}
        />
        <ToggleRow
          label="Hide genre filter in Discover"
          checked={value.removeGenreSelector}
          change={(removeGenreSelector) => set({ removeGenreSelector })}
        />
      </SettingsGroup>
    </>
  );
}

const MENU = [
  ["/anime", "Anime"],
  ["/manga", "Manga"],
  ["/films", "Films"],
  ["/series", "TV shows"],
  ["/library", "Library"],
  ["/downloads", "Downloads"],
] as const;

export function GeneralPreferences({ settings, update }: Props) {
  const { data: diagnostics } = useDiagnostics();
  const { appearance, app } = settings;
  const hidden = appearance.unpinnedMenuItems;
  return (
    <>
      <SettingsGroup title="Opening Vestra">
        <SelectRow
          label="Start page"
          description="The page Vestra opens on."
          value={app.startupPage}
          options={[
            ["/", "Home"],
            ["/discover", "Discover"],
            ["/anime", "Anime"],
            ["/manga", "Manga"],
            ["/films", "Films"],
            ["/series", "TV shows"],
            ["/library", "Library"],
          ]}
          change={(startupPage) => update({ app: { startupPage } })}
        />
        <ToggleRow
          label="Show status bar"
          description="Library counts and update notices along the bottom."
          checked={app.showStatusBar}
          change={(showStatusBar) => update({ app: { showStatusBar } })}
        />
        <SettingRow
          label="Set up Vestra again"
          description="Choose what you watch and add sources. Nothing you have is removed."
        >
          <Link className="btn" to="/welcome">
            Open setup
          </Link>
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title="Top menu">
        <SettingRow
          label="Pages in the top menu"
          description="Pages you switch off move to the profile menu."
          wide
        >
          <div
            className="ui-pills"
            role="group"
            aria-label="Pages in the top menu"
          >
            {MENU.map(([to, name]) => {
              const shown = !hidden.includes(to);
              return (
                <button
                  key={to}
                  type="button"
                  aria-pressed={shown}
                  onClick={() =>
                    update({
                      appearance: {
                        unpinnedMenuItems: shown
                          ? [...hidden, to]
                          : hidden.filter((item) => item !== to),
                      },
                    })
                  }
                >
                  {name}
                </button>
              );
            })}
          </div>
        </SettingRow>
        <ToggleRow
          label="Hide search in the top menu"
          checked={appearance.hideTopNavbar}
          change={(hideTopNavbar) => update({ appearance: { hideTopNavbar } })}
        />
        <SelectRow
          label="Load pages ahead"
          description="Gets Settings and Downloads ready before you click them."
          value={appearance.navigationPreloading}
          options={[
            ["disabled", "Never"],
            ["intent", "On hover"],
            ["faster-intent", "On hover, sooner"],
            ["viewport", "As soon as possible"],
          ]}
          change={(navigationPreloading) =>
            update({ appearance: { navigationPreloading } })
          }
        />
      </SettingsGroup>
      <SettingsGroup title="Extensions">
        <ToggleRow
          label="Enable Extension Secure Mode"
          description="Blocks extensions that ask for your source sessions, library or progress. Ordinary streaming sources keep working, and extensions stay isolated either way."
          checked={settings.extensions.secureMode}
          change={(secureMode) => update({ extensions: { secureMode } })}
        />
      </SettingsGroup>
      <SettingsBlock
        title="On this computer"
        keywords="data directory folder files indexed workspace storage"
      >
        <dl className="settings-facts">
          <div>
            <dt>Data folder</dt>
            <dd data-selectable>{diagnostics?.dataDir ?? "Loading…"}</dd>
          </div>
          <div>
            <dt>Files indexed</dt>
            <dd>{diagnostics?.counts.localFiles ?? 0}</dd>
          </div>
          <div>
            <dt>Media folders</dt>
            <dd>{settings.library.folders.length}</dd>
          </div>
        </dl>
      </SettingsBlock>
    </>
  );
}

export function PlaybackPreferences({ settings, update }: Props) {
  const value = settings.playback;
  const set = (patch: Partial<Settings["playback"]>) =>
    update({ playback: patch });
  const sources = useQuery({
    queryKey: ["anime-sources"],
    queryFn: bridge.anime.sources,
  });
  const chosen = value.defaultEpisodeSource;
  const listed = sources.data ?? [];
  return (
    <>
      <SettingsGroup title="Episodes">
        <ToggleRow
          label="Play the next episode"
          description="Continues when the current episode ends."
          checked={value.autoplayNext}
          change={(autoplayNext) => set({ autoplayNext })}
        />
        <ToggleRow
          label="Show opening and ending skips"
          description="Offers a skip button when timestamps are available."
          checked={value.skipSegments}
          change={(skipSegments) => set({ skipSegments })}
        />
        <ToggleRow
          label="Skip openings and endings automatically"
          description="Jumps past them without asking."
          checked={value.autoSkipSegments}
          disabled={!value.skipSegments}
          change={(autoSkipSegments) => set({ autoSkipSegments })}
        />
        <SelectRow
          label="Default episode source"
          description="Used when you open a title fresh."
          value={chosen ?? ""}
          options={[
            ["", "Remember last source"],
            ["local", "Local library"],
            ...(chosen &&
            chosen !== "local" &&
            !listed.some((source) => source.id === chosen)
              ? [[chosen, "Unavailable source"] as const]
              : []),
            ...listed.map((source) => [source.id, source.name] as const),
          ]}
          change={(source) => set({ defaultEpisodeSource: source || null })}
        />
      </SettingsGroup>
      <SettingsGroup title="Progress and history">
        <ToggleRow
          label="Remember playback position"
          description="Resumes where you left off."
          checked={value.rememberPosition}
          change={(rememberPosition) => set({ rememberPosition })}
        />
        <ToggleRow
          label="Automatically update watch progress"
          description="Marks episodes as you watch. You can still mark them by hand."
          checked={value.autoUpdateProgress}
          change={(autoUpdateProgress) => set({ autoUpdateProgress })}
        />
        <ToggleRow
          label="Enable watch history"
          description="Keeps a list of what you watched. Turning it off keeps what is already there."
          checked={settings.privacy.trackHistory}
          change={(trackHistory) => update({ privacy: { trackHistory } })}
        />
      </SettingsGroup>
      <SettingsGroup title="Player">
        <SelectRow
          label="Seek step"
          description="How far the skip buttons move."
          value={value.seekStepSeconds}
          options={[5, 10, 15, 30, 60].map(
            (seconds) => [seconds, `${seconds} seconds`] as const,
          )}
          change={(seekStepSeconds) => set({ seekStepSeconds })}
        />
        <SelectRow
          label="Hardware decoding"
          description="Try Software if video looks wrong. Restart Vestra to apply."
          value={value.hardwareDecoding}
          options={[
            ["auto-safe", "Automatic (safe)"],
            ["auto", "Automatic"],
            ["no", "Software"],
          ]}
          change={(hardwareDecoding) => set({ hardwareDecoding })}
        />
      </SettingsGroup>
    </>
  );
}

export function LibraryPreferences({ settings: s, update }: Props) {
  const cache = useQueryClient();
  const [draft, setDraft] = useState(
    JSON.stringify(s.library.scanner, null, 2),
  );
  const [message, setMessage] = useState("");
  let parsed: ReturnType<typeof scannerConfigSchema.parse> | undefined;
  let problem = "";
  try {
    parsed = scannerConfigSchema.parse(JSON.parse(draft));
  } catch (e) {
    problem = e instanceof Error ? e.message : "Invalid configuration";
  }
  const transfer = useMutation({
    mutationFn: async (kind: "import" | "export") => {
      const result =
        kind === "import"
          ? await bridge.settings.importLocal()
          : await bridge.settings.exportLocal();
      if (result && typeof result === "object") {
        cache.setQueryData(keys.settings, result);
        setDraft(JSON.stringify(result.library.scanner, null, 2));
      }
      setMessage(
        result
          ? `Configuration ${kind === "import" ? "imported" : "exported"}.`
          : "Canceled.",
      );
    },
  });
  return (
    <>
      <SettingsGroup title="Scanning">
        <ToggleRow
          label="Refresh library on startup"
          description="Scans in the background after Vestra opens."
          checked={s.library.scanOnStartup}
          change={(scanOnStartup) => update({ library: { scanOnStartup } })}
        />
        <ToggleRow
          label="Automatically refresh library"
          description="Checks your folders every minute. Changes deep inside subfolders may need a manual scan."
          checked={s.library.autoRefresh}
          change={(autoRefresh) => update({ library: { autoRefresh } })}
        />
        <ToggleRow
          label="Match metadata automatically"
          checked={s.library.autoMatchMetadata}
          change={(autoMatchMetadata) =>
            update({ library: { autoMatchMetadata } })
          }
        />
      </SettingsGroup>
      <SettingsBlock
        title="Advanced scanner configuration"
        keywords="JSON import export restore default excluded directories depth"
        note="Limits for the next scan. System folders and symlinks are always skipped, and nothing already in your library is removed."
      >
        <textarea
          aria-label="Scanner configuration JSON"
          aria-invalid={!!problem}
          aria-describedby={problem ? "scanner-error" : undefined}
          spellCheck={false}
          className="textarea"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        {problem && (
          <p id="scanner-error" role="alert" className="ui-error">
            {problem}
          </p>
        )}
        <div className="ui-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={!parsed}
            onClick={() => {
              if (parsed) update({ library: { scanner: parsed } });
            }}
          >
            Apply scanner configuration
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setDraft(
                JSON.stringify(DEFAULT_SETTINGS.library.scanner, null, 2),
              );
              update({
                library: { scanner: DEFAULT_SETTINGS.library.scanner },
              });
            }}
          >
            Restore scanner defaults
          </button>
        </div>
        <div className="settings-split">
          <p className="ui-hint">
            Move your scan settings to another computer. Folder paths, accounts
            and credentials are left out.
          </p>
          <div className="ui-actions">
            <button
              type="button"
              className="btn"
              disabled={transfer.isPending}
              onClick={() => transfer.mutate("export")}
            >
              Export
            </button>
            <button
              type="button"
              className="btn"
              disabled={transfer.isPending}
              onClick={() => transfer.mutate("import")}
            >
              Import
            </button>
          </div>
        </div>
        {transfer.error && (
          <p role="alert" className="ui-error">
            {transfer.error.message}
          </p>
        )}
        <p role="status" className="ui-hint">
          {message}
        </p>
      </SettingsBlock>
    </>
  );
}
