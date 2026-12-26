import { Check } from "lucide-react";

import type { AnimePlayerProviders } from "../../../../shared/anime";

import { PlayerPanel } from "./player-panel";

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
      <ul>
        {providers.options.map(({ id, name }) => {
          const current = id === providers.active;
          return (
            <li key={id}>
              <button
                type="button"
                className="player-row"
                aria-pressed={current}
                disabled={current || providers.pending !== null}
                onClick={() => onChoose(id)}
              >
                <span>{name}</span>
                {current ? <Check aria-hidden="true" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {providers.pending ? (
        <p role="status" className="player-note">
          Finding this video on{" "}
          {providers.options.find(({ id }) => id === providers.pending)?.name ??
            "that source"}
          …
        </p>
      ) : null}
      {providers.error ? (
        <p role="alert" className="player-note" data-error>
          {providers.error}
        </p>
      ) : null}
    </PlayerPanel>
  );
}
