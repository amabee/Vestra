import { Check, ChevronRight, Minus, Plus } from "lucide-react";
import { useEffect, useState } from "react";

import { bridge, type MpvState, type MpvTrack } from "@/lib/bridge";

import type { AnimePlayerProviders } from "../../../../shared/anime";

import { SourceList } from "./anime-provider-menu";
import { PlayerPanel } from "./player-panel";
import {
  getSubtitleColor,
  getSubtitleFont,
  saveSubtitleColor,
  saveSubtitleFont,
} from "./subtitle-style";

/**
 * The settings menu, anchored to its button and drawn over the video.
 *
 * This is a menu rather than a dialog because it can now afford to be one:
 * it lives in the transparent window stacked above mpv's surface, so it
 * floats over the picture instead of displacing it.
 *
 * Settings are grouped under parents: Subtitles holds everything about how
 * subtitles look and sound, More holds the rest. Every option is at most
 * three clicks away.
 */

type Page =
  | "root"
  | "source"
  | "quality"
  | "speed"
  | "audio"
  | "subtitle-group"
  | "subtitles"
  | "delay"
  | "size"
  | "font"
  | "color"
  | "more"
  | "keys";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const SIZES = [0.75, 0.9, 1, 1.15, 1.3, 1.5] as const;

/** Subtitle colours offered as swatches. White is mpv's default. */
const SUBTITLE_COLORS: [string, string][] = [
  ["White", "#FFFFFF"],
  ["Yellow", "#FFE600"],
  ["Green", "#7CFC00"],
  ["Cyan", "#00E5FF"],
  ["Pink", "#FF6EC7"],
];

/**
 * Shortcuts, grouped the way they are reached for.
 *
 * Listed here rather than left to be discovered: none of them are visible in
 * the interface, so an unlisted shortcut may as well not exist.
 */
const shortcuts = (
  seekStep: number,
): { group: string; keys: [string[], string][] }[] => [
  {
    group: "Playback",
    keys: [
      [["Space", "K"], "Play or pause"],
      [["J", "L"], `Back or forward ${seekStep} seconds`],
      [["\u2190", "\u2192"], "Back or forward 5 seconds"],
      [["0 to 9"], "Jump to 0 to 90% of the video"],
      [["[", "]"], "Slower or faster"],
    ],
  },
  {
    group: "Episode",
    keys: [
      [["N", "P"], "Next or previous episode"],
      [["S"], "Skip the opening or ending"],
    ],
  },
  {
    group: "Sound and subtitles",
    keys: [
      [["\u2191", "\u2193"], "Volume"],
      [["M"], "Mute"],
      [["V"], "Show or hide subtitles"],
    ],
  },
  {
    group: "Window",
    keys: [
      [["F"], "Fullscreen"],
      [["Esc"], "Leave fullscreen, or close the player"],
    ],
  },
];

export function SettingsMenu({
  mpv,
  native,
  seekStep,
  onSpeed,
  onClose,
  onOpenAppSettings,
  reportableSkips = [],
  streamSource = null,
  activeStream = null,
  sources = null,
  onChooseSource,
}: {
  mpv: MpvState;
  /** Playing in mpv, which is what offers audio and subtitle tracks. */
  native: boolean;
  seekStep: number;
  onSpeed: (speed: number) => void;
  onClose: () => void;
  onOpenAppSettings: () => void;
  /** Ranges that came from AniSkip, so can be voted down. */
  reportableSkips?: readonly string[];
  /** The add-on stream this episode came from, when it offers qualities. */
  streamSource?: string | null;
  /** The stream playing now. */
  activeStream?: string | null;
  /** Where this could play from. Null for something with only one place. */
  sources?: AnimePlayerProviders | null;
  onChooseSource?: (id: string) => void;
}) {
  const [reported, setReported] = useState<
    "idle" | "sending" | "done" | "failed"
  >("idle");
  const [page, setPage] = useState<Page>("root");
  const [font, setFont] = useState<string | null>(getSubtitleFont);
  const [color, setColor] = useState<string | null>(getSubtitleColor);
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  // Escape steps back one page. Pressing outside is handled by the controls.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      if (page === "root") onClose();
      else setPage(parentOf(page));
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [page, onClose]);

  const audio = mpv.tracks.filter((track) => track.type === "audio");
  const subtitles = mpv.tracks.filter((track) => track.type === "sub");
  const activeSubtitle = subtitles.find((track) => track.selected);
  const trackValue =
    subtitles.length === 0
      ? "None"
      : mpv.subtitleVisible && activeSubtitle
        ? describe(activeSubtitle)
        : "Off";

  return (
    <PlayerPanel
      label="Player settings"
      page={page}
      title={page === "root" ? undefined : titleFor(page)}
      onBack={page === "root" ? undefined : () => setPage(parentOf(page))}
    >
      {page === "root" ? (
        <>
          {sources?.options.length ? (
            <Row
              label="Source"
              value={
                sources.pending
                  ? "Switching…"
                  : (sources.options.find(({ id }) => id === sources.active)
                      ?.name ?? "Unknown")
              }
              onClick={() => setPage("source")}
            />
          ) : null}
          {streamSource ? (
            <Row
              label="Quality"
              value={
                activeStream && activeStream !== streamSource
                  ? "Selected"
                  : "Auto (HD first)"
              }
              onClick={() => setPage("quality")}
            />
          ) : null}
          <Row
            label="Playback speed"
            value={mpv.speed === 1 ? "Normal" : `${mpv.speed}×`}
            onClick={() => setPage("speed")}
          />
          {native ? (
            <>
              <Row
                label="Audio"
                value={describe(audio.find((track) => track.selected))}
                onClick={() => setPage("audio")}
                disabled={audio.length === 0}
              />
              <Row
                label="Subtitles"
                value={trackValue}
                onClick={() => setPage("subtitle-group")}
              />
            </>
          ) : null}
          <Row label="More" value="" onClick={() => setPage("more")} />
        </>
      ) : null}

      {page === "source" && sources ? (
        <>
          <SourceList
            sources={sources}
            onChoose={(id) => onChooseSource?.(id)}
          />
          {sources.options.length > 1 && !sources.pending && !sources.error ? (
            <p className="player-note">
              Switching keeps your place in the video.
            </p>
          ) : null}
        </>
      ) : null}

      {page === "quality" && streamSource ? (
        <QualityList streamSource={streamSource} activeStream={activeStream} />
      ) : null}

      {page === "speed"
        ? SPEEDS.map((value) => (
            <Option
              key={value}
              label={value === 1 ? "Normal" : `${value}×`}
              selected={Math.abs(mpv.speed - value) < 0.01}
              onSelect={() => {
                onSpeed(value);
              }}
            />
          ))
        : null}

      {page === "audio"
        ? audio.map((track) => (
            <Option
              key={track.id}
              label={describe(track)}
              selected={track.selected}
              onSelect={() => {
                void bridge.mpv
                  .selectTrack("audio", track.id)
                  .catch(() => undefined);
              }}
            />
          ))
        : null}

      {page === "subtitle-group" ? (
        <>
          {subtitles.length === 0 ? (
            <p className="player-note">
              No subtitles for this source. Font, size and delay still apply to
              any that come later.
            </p>
          ) : null}
          <Row
            label="Track"
            value={trackValue}
            onClick={() => setPage("subtitles")}
            disabled={subtitles.length === 0}
          />
          <Row
            label="Font"
            value={font ?? "Default"}
            onClick={() => setPage("font")}
          />
          <Row
            label="Colour"
            value={
              color
                ? (SUBTITLE_COLORS.find(([, hex]) => hex === color)?.[0] ??
                  color)
                : "White"
            }
            onClick={() => setPage("color")}
          />
          <Row
            label="Size"
            value={
              mpv.subtitleScale === 1
                ? "Default"
                : `${Math.round(mpv.subtitleScale * 100)}%`
            }
            onClick={() => setPage("size")}
          />
          <Row
            label="Delay"
            value={`${mpv.subtitleDelay > 0 ? "+" : ""}${mpv.subtitleDelay.toFixed(1)}s`}
            onClick={() => setPage("delay")}
          />
        </>
      ) : null}

      {page === "subtitles" ? (
        <>
          <Option
            label="Off"
            selected={!mpv.subtitleVisible || !activeSubtitle}
            onSelect={() => {
              void bridge.mpv.setSubtitleVisible(false).catch(() => undefined);
            }}
          />
          {subtitles.map((track) => (
            <Option
              key={track.id}
              label={describe(track)}
              selected={mpv.subtitleVisible && track.selected}
              onSelect={() => {
                void (async () => {
                  await bridge.mpv.selectTrack("sub", track.id);
                  await bridge.mpv.setSubtitleVisible(true);
                })().catch(() => undefined);
              }}
            />
          ))}
        </>
      ) : null}

      {page === "font" ? (
        <FontPage
          font={font}
          onChange={(family) => {
            saveSubtitleFont(family);
            setFont(family);
          }}
        />
      ) : null}

      {page === "color" ? (
        <div className="player-form">
          <p className="player-note">
            Pick a text colour. Subtitles that style their own text may keep
            their colours.
          </p>
          {appearanceError ? (
            <p role="alert" className="player-note" data-error>
              {appearanceError}
            </p>
          ) : null}
          <div className="player-swatches">
            {SUBTITLE_COLORS.map(([name, hex]) => {
              const selected = (color ?? "#FFFFFF") === hex;
              return (
                <button
                  key={hex}
                  type="button"
                  title={name}
                  aria-label={`Subtitle colour ${name}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setAppearanceError(null);
                    void bridge.mpv
                      .setSubtitleColor(hex)
                      .then(() => {
                        saveSubtitleColor(hex);
                        setColor(hex);
                      })
                      .catch(() =>
                        setAppearanceError(
                          "Could not apply subtitle colour. Try again.",
                        ),
                      );
                  }}
                  style={{ backgroundColor: hex }}
                >
                  {selected ? <Check aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {page === "delay" ? (
        <div className="player-form">
          <p className="player-note">Negative values show subtitles earlier.</p>
          <div className="player-stepper">
            <Step
              label="Show subtitles 0.5 seconds earlier"
              icon={Minus}
              onClick={() => {
                void bridge.mpv
                  .setSubtitleDelay(mpv.subtitleDelay - 0.5)
                  .catch(() => undefined);
              }}
            />
            <output>
              {mpv.subtitleDelay > 0 ? "+" : ""}
              {mpv.subtitleDelay.toFixed(1)}s
            </output>
            <Step
              label="Show subtitles 0.5 seconds later"
              icon={Plus}
              onClick={() => {
                void bridge.mpv
                  .setSubtitleDelay(mpv.subtitleDelay + 0.5)
                  .catch(() => undefined);
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              void bridge.mpv.setSubtitleDelay(0).catch(() => undefined);
            }}
            className="player-button"
          >
            Reset
          </button>
        </div>
      ) : null}

      {page === "size"
        ? SIZES.map((scale) => (
            <Option
              key={scale}
              label={scale === 1 ? "Default" : `${Math.round(scale * 100)}%`}
              selected={Math.abs(mpv.subtitleScale - scale) < 0.01}
              onSelect={() => {
                void bridge.mpv.setSubtitleScale(scale).catch(() => undefined);
              }}
            />
          ))
        : null}

      {page === "more" ? (
        <>
          {/*
            Timings are community-submitted and occasionally belong to another
            cut of the episode. Reporting corrects them for everyone rather
            than leaving each viewer to work around it.

            Shown only when there is something to report: a range read from the
            file's own chapters has no submission behind it. Sends once, then
            says so, because this writes to a shared database.
          */}
          {reportableSkips.length > 0 ? (
            <Row
              label="Report wrong timing"
              value={
                reported === "done"
                  ? "Reported"
                  : reported === "sending"
                    ? "Sending…"
                    : reported === "failed"
                      ? "Could not send"
                      : ""
              }
              disabled={reported === "sending" || reported === "done"}
              onClick={() => {
                setReported("sending");
                void Promise.all(
                  reportableSkips.map((id) => bridge.media.reportSkip(id)),
                )
                  .then((results) => {
                    setReported(results.some(Boolean) ? "done" : "failed");
                  })
                  .catch(() => setReported("failed"));
              }}
            />
          ) : null}
          <Row
            label="Keyboard shortcuts"
            value=""
            onClick={() => setPage("keys")}
          />

          {/* Everything above is scoped to what is playing. Theme, accent and
              library folders are not, and live on a page this window is
              covering — so reaching them means leaving the player, which the
              row says rather than springing it. */}
          <Row
            label="App settings"
            value="Leaves the player"
            onClick={onOpenAppSettings}
          />
        </>
      ) : null}

      {page === "keys" ? (
        <div className="player-keys">
          {shortcuts(seekStep).map((section) => (
            <section key={section.group}>
              <h3>{section.group}</h3>
              <dl>
                {section.keys.map(([keys, description]) => (
                  <div key={description}>
                    <dt>
                      {keys.map((key) => (
                        <kbd key={key}>{key}</kbd>
                      ))}
                    </dt>
                    <dd>{description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      ) : null}
    </PlayerPanel>
  );
}

/** The page a back step returns to. Subtitle pages go back to Subtitles. */
function parentOf(page: Page): Page {
  switch (page) {
    case "subtitles":
    case "delay":
    case "size":
    case "font":
    case "color":
      return "subtitle-group";
    case "subtitle-group":
    case "more":
      return "root";
    case "keys":
      return "more";
    default:
      return "root";
  }
}

function titleFor(page: Page): string {
  switch (page) {
    case "source":
      return "Source";
    case "quality":
      return "Quality";
    case "speed":
      return "Playback speed";
    case "audio":
      return "Audio";
    case "subtitle-group":
      return "Subtitles";
    case "subtitles":
      return "Subtitle track";
    case "delay":
      return "Subtitle delay";
    case "size":
      return "Subtitle size";
    case "font":
      return "Subtitle font";
    case "color":
      return "Subtitle colour";
    case "more":
      return "More";
    case "keys":
      return "Keyboard shortcuts";
    default:
      return "Settings";
  }
}

/** Fonts that come with Windows, offered in the subtitle font list. */
const SUBTITLE_FONTS = [
  "Arial",
  "Arial Black",
  "Calibri",
  "Cambria",
  "Comic Sans MS",
  "Consolas",
  "Courier New",
  "Georgia",
  "Impact",
  "Segoe UI",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Verdana",
];

/**
 * Pick the subtitle font from a list, or search Google Fonts and install one.
 *
 * A font saved earlier that is not in the list still shows at the top, so it
 * is not lost.
 */
function FontPage({
  font,
  onChange,
}: {
  font: string | null;
  onChange: (family: string | null) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [installed, setInstalled] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);

  useEffect(() => {
    void bridge.subtitleFonts
      .installed()
      .then(setInstalled)
      .catch(() => setInstalled([]));
  }, []);

  useEffect(() => {
    const needle = query.trim();
    setResults([]);
    setSearchError(null);
    if (needle.length < 2) {
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      bridge.subtitleFonts
        .search(needle)
        .then((found) => {
          if (!cancelled) setResults(found);
        })
        .catch(() => {
          if (!cancelled)
            setSearchError(
              "Could not search Google Fonts. Check your connection and try again.",
            );
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const options = Array.from(
    new Set([...(font ? [font] : []), ...installed, ...SUBTITLE_FONTS]),
  );

  const apply = (family: string | null) => {
    setError(null);
    setPending(true);
    return bridge.mpv
      .setSubtitleFont(family)
      .then(() => onChange(family))
      .catch(() => setError("Could not apply subtitle font. Try again."))
      .finally(() => setPending(false));
  };

  const install = (family: string) => {
    setError(null);
    setInstalling(family);
    void bridge.subtitleFonts
      .install(family)
      .then(() => {
        setInstalled((list) =>
          list.includes(family) ? list : [...list, family],
        );
        return apply(family);
      })
      .catch((cause: unknown) =>
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not install that font. Try again.",
        ),
      )
      .finally(() => setInstalling(null));
  };

  return (
    <div className="player-form">
      <p className="player-note">
        Pick a font for the subtitles, or search Google Fonts to install one.
      </p>
      <select
        value={font ?? ""}
        disabled={pending || installing !== null}
        aria-label="Subtitle font"
        onChange={(event) => apply(event.target.value || null)}
      >
        <option value="">Default font</option>
        {options.map((name) => (
          <option key={name} value={name} style={{ fontFamily: name }}>
            {name}
          </option>
        ))}
      </select>

      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search Google Fonts"
        aria-label="Search Google Fonts"
      />
      {searching ? (
        <p role="status" className="player-note">
          Searching…
        </p>
      ) : null}
      {searchError ? (
        <p role="alert" className="player-note" data-error>
          {searchError}
        </p>
      ) : null}
      {!searching &&
      !searchError &&
      query.trim().length >= 2 &&
      results.length === 0 ? (
        <p role="status" className="player-note">
          No matching fonts.
        </p>
      ) : null}
      {results.length > 0 ? (
        <ul>
          {results.map((family) => (
            <li key={family}>
              <button
                type="button"
                disabled={installing !== null || pending}
                onClick={() =>
                  installed.includes(family)
                    ? void apply(family)
                    : install(family)
                }
                className="player-row"
                style={{ fontFamily: family }}
              >
                <span>{family}</span>
                <span>
                  {installing === family
                    ? "Installing…"
                    : installed.includes(family)
                      ? "Installed"
                      : "Install"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="player-note" data-error>
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The qualities the add-on offers for this episode.
 *
 * A choice goes to the catalogue window, which reopens the episode on that
 * stream at the current position.
 */
function QualityList({
  streamSource,
  activeStream,
}: {
  streamSource: string;
  activeStream: string | null;
}) {
  // Plain fetch rather than a query: this window has no query provider.
  const [state, setState] = useState<{
    status: "loading" | "ready" | "failed";
    choices: { locator: string; label: string }[];
  }>({ status: "loading", choices: [] });

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading", choices: [] });
    bridge.media
      .streamQualities(streamSource)
      .then((choices) => {
        if (!cancelled) setState({ status: "ready", choices });
      })
      .catch(() => {
        if (!cancelled) setState({ status: "failed", choices: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [streamSource, attempt]);

  if (state.status === "loading") {
    return (
      <p role="status" className="player-note">
        Loading qualities…
      </p>
    );
  }
  if (state.status === "failed") {
    return (
      <p role="alert" className="player-note">
        Could not load qualities. Your current video is unchanged.
        <button
          type="button"
          className="ml-2 font-semibold text-white underline"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Retry
        </button>
      </p>
    );
  }
  if (state.choices.length === 0) {
    return <p className="player-note">No other qualities.</p>;
  }

  return (
    <>
      <Option
        label="Auto (HD first)"
        selected={activeStream === streamSource}
        onSelect={() => {
          void bridge.player.setQuality(streamSource).catch(() => undefined);
        }}
      />
      {state.choices.map((choice) => (
        <Option
          key={choice.locator}
          label={choice.label}
          selected={activeStream === choice.locator}
          onSelect={() => {
            void bridge.player
              .setQuality(choice.locator)
              .catch(() => undefined);
          }}
        />
      ))}
    </>
  );
}

function Row({
  label,
  value,
  onClick,
  disabled = false,
}: {
  label: string;
  value: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="player-row"
      onClick={onClick}
      disabled={disabled}
    >
      <span>{label}</span>
      <span>{value}</span>
      <ChevronRight aria-hidden="true" data-more />
    </button>
  );
}

function Option({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className="player-row"
      aria-pressed={selected}
      onClick={onSelect}
    >
      <span>{label}</span>
      {selected ? <Check aria-hidden="true" /> : null}
    </button>
  );
}

function Step({
  label,
  icon: Icon,
  onClick,
}: {
  label: string;
  icon: typeof Plus;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="player-icon"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon aria-hidden="true" />
    </button>
  );
}

/** A readable name for a track, falling back through what the file provides. */
function describe(track: MpvTrack | undefined): string {
  if (!track) return "None";
  if (track.title) {
    return track.language &&
      track.title.toLowerCase() !== track.language.toLowerCase()
      ? `${track.title} (${track.language})`
      : track.title;
  }
  if (track.language) return track.language.toUpperCase();
  return `Track ${track.id}`;
}
