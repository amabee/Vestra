import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import type { MediaItem } from "@vestra/types";

import { bridge } from "@/lib/bridge";
import { keys, useSettings } from "@/lib/queries";
import { rememberedShowProvider } from "@/lib/show-provider";
import "./anime-command.css";

export function animeDetailsHref(item: MediaItem, source: string) {
  const provider = rememberedShowProvider(item) ?? source;
  const path = `/media/${encodeURIComponent(item.source)}/anime/${encodeURIComponent(item.sourceId)}`;
  return provider
    ? `${path}?${new URLSearchParams({ source: provider })}`
    : path;
}

export function screenDetailsHref(item: MediaItem) {
  return `/media/${encodeURIComponent(item.source)}/${item.kind}/${encodeURIComponent(item.sourceId)}`;
}

const shortcutKey = /Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K";

export function MediaCommand({
  items = [],
  source = "",
  kind = "anime",
  compact = false,
  hint = false,
  onOpenTitle,
  onSearch,
}: {
  /** Icon only, for the top bar. */
  compact?: boolean;
  /** Only the shortcut, for the end of a search field. */
  hint?: boolean;
  items?: MediaItem[];
  source?: string;
  kind?: "anime" | "movie" | "tv" | "manga" | "catalogue";
  onSearch?: (query: string) => void;
  onOpenTitle?: (element: HTMLElement | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();
  const [value, setValue] = useState("");
  const [selected, setSelected] = useState(0);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const cache = useQueryClient();
  const settings = useSettings();
  const theme = useMutation({
    mutationFn: (next: "light" | "dark") =>
      bridge.settings.patch({ appearance: { theme: next } }),
    onSuccess: (updated) => cache.setQueryData(keys.settings, updated),
  });
  function close() {
    dialog.current?.close();
    opener.current?.focus({ preventScroll: true });
  }
  function open() {
    if (dialog.current?.open) {
      close();
      return;
    }
    if (document.querySelector("dialog[open]")) return;
    opener.current =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : button.current;
    setValue("");
    setSelected(0);
    dialog.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === "k" &&
        !event.repeat
      ) {
        if (document.querySelector("dialog[open]") && !dialog.current?.open)
          return;
        event.preventDefault();
        open();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  const label = kind === "movie" ? "movies" : kind === "tv" ? "TV shows" : kind;
  const query = value.trim();
  const normalized = query.toLowerCase();
  const nextTheme =
    document.documentElement.dataset.colorMode === "light" ? "dark" : "light";
  const themeLabel = `Switch to ${nextTheme} mode`;
  const commands = items
    .filter((item) => item.title.toLowerCase().includes(normalized))
    .slice(0, 5)
    .map((item) => ({
      label: item.title,
      run: () => {
        onOpenTitle?.(opener.current);
        void navigate(
          kind === "anime"
            ? animeDetailsHref(item, source)
            : screenDetailsHref(item),
        );
      },
    }));
  if (query)
    commands.push({
      label: `Search ${label} for “${query}”`,
      run: () => {
        if (onSearch) {
          onSearch(query);
          return;
        }
        if (kind === "catalogue") {
          void navigate(`/search?${new URLSearchParams({ q: query })}`);
          return;
        }
        if (kind !== "anime") {
          void navigate(
            `${kind === "movie" ? "/films" : "/series"}?${new URLSearchParams({ q: query })}`,
          );
          return;
        }
        const next = new URLSearchParams({ q: query, view: "discover" });
        if (source) next.set("source", source);
        else if (params.get("source"))
          next.set("source", params.get("source")!);
        void navigate(`/anime?${next}`);
      },
    });
  if (
    settings.data &&
    !theme.isPending &&
    (!query || `theme appearance ${themeLabel}`.includes(normalized))
  )
    commands.push({ label: themeLabel, run: () => theme.mutate(nextTheme) });
  const active = Math.min(selected, Math.max(0, commands.length - 1));
  function run(index: number) {
    const command = commands[index];
    if (!command) return;
    close();
    command.run();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        data-anime-return="quick-search"
        className={compact ? "cine-top-icon" : "anime-quick-search"}
        aria-haspopup="dialog"
        aria-label={compact ? "Search" : hint ? "Quick search" : undefined}
        title={
          compact
            ? `Search (${shortcutKey})`
            : hint
              ? `Quick search (${shortcutKey})`
              : undefined
        }
        onClick={open}
      >
        {compact ? (
          <Search size={20} strokeWidth={1.7} aria-hidden="true" />
        ) : hint ? (
          <kbd>{shortcutKey}</kbd>
        ) : (
          <>
            <Search size={16} /> Quick search <kbd>{shortcutKey}</kbd>
          </>
        )}
      </button>
      <dialog
        ref={dialog}
        className="anime-command"
        aria-label={`${label[0]!.toUpperCase()}${label.slice(1)} command palette`}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <div className="anime-command-input">
          <Search size={18} />
          <input
            ref={input}
            role="combobox"
            aria-label={`Search ${label} or commands`}
            aria-expanded="true"
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={
              commands.length ? `${id}-${active}` : undefined
            }
            placeholder={`Search ${label} or commands…`}
            value={value}
            maxLength={200}
            onChange={(event) => {
              setValue(event.target.value);
              setSelected(0);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (
                (event.key === "ArrowDown" || event.key === "ArrowUp") &&
                commands.length
              ) {
                event.preventDefault();
                const direction = event.key === "ArrowDown" ? 1 : -1;
                setSelected(
                  (active + direction + commands.length) % commands.length,
                );
              } else if (event.key === "Enter") {
                event.preventDefault();
                run(active);
              }
            }}
          />
          <button
            type="button"
            aria-label="Close command palette"
            onClick={close}
          >
            <kbd>Esc</kbd>
          </button>
        </div>
        <div id={id} role="listbox" aria-label="Commands">
          {commands.map((command, index) => (
            <div
              key={`${command.label}-${index}`}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === active}
              onPointerMove={() => setSelected(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => run(index)}
            >
              {command.label}
            </div>
          ))}
        </div>
        <footer>
          <kbd>↑</kbd> <kbd>↓</kbd> Navigate <kbd>↵</kbd> Select
        </footer>
      </dialog>
      {theme.isError && (
        <span role="alert">
          Could not change appearance. Try again from Quick search.
        </span>
      )}
    </>
  );
}
