import { Check } from "lucide-react";

import type { AnimePlayerProviders } from "../../../../shared/anime";

import { PlayerPanel } from "./player-panel";

/** The sources that could play this, with the one in use ticked. */
export function SourceList({
  sources,
  onChoose,
}: {
  sources: AnimePlayerProviders;
  onChoose: (id: string) => void;
}) {
  const waiting = sources.options.find(({ id }) => id === sources.pending);
  return (
    <>
      <ul>
        {sources.options.map(({ id, name }) => {
          const current = id === sources.active;
          const missing = !current && !!sources.unavailable?.includes(id);
          return (
            <li key={id}>
              <button
                type="button"
                className="player-row"
                aria-pressed={current}
                disabled={current || missing || sources.pending !== null}
                onClick={() => onChoose(id)}
              >
                <span>{name}</span>
                {current ? <Check aria-hidden="true" /> : null}
                {missing ? <span>Not available</span> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {sources.pending ? (
        <p role="status" className="player-note">
          Finding this video on {waiting?.name ?? "that source"}…
        </p>
      ) : null}
      {sources.error ? (
        <p role="alert" className="player-note" data-error>
          {sources.error}
        </p>
      ) : null}
    </>
  );
}

export function AnimeProviderMenu({
  providers,
  onChoose,
  onClose,
}: {
  providers: AnimePlayerProviders;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <PlayerPanel
      label="Playback providers"
      title="Choose a source"
      onClose={onClose}
    >
      <SourceList sources={providers} onChoose={onChoose} />
    </PlayerPanel>
  );
}
