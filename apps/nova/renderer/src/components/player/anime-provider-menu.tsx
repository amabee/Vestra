import type { AnimePlayerProviders } from "../../../../shared/anime";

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
    <section
      aria-label="Playback providers"
      onKeyDown={(event) => {
        if (event.key === " " && event.target instanceof HTMLButtonElement)
          event.stopPropagation();
      }}
      className="w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-white/20 bg-neutral-950 p-2 text-sm text-white shadow-xl"
    >
      <div className="flex items-center justify-between gap-2 px-2 pb-1">
        <h2 className="font-medium">Playback provider</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-2 py-2 text-white/70 hover:bg-white/10"
        >
          Done
        </button>
      </div>
      <ul className="max-h-[40vh] overflow-y-auto">
        {providers.options.map(({ id, name }) => (
          <li key={id}>
            <button
              type="button"
              aria-pressed={id === providers.active}
              disabled={id === providers.active || providers.pending !== null}
              onClick={() => onChoose(id)}
              className="flex min-h-10 w-full items-center justify-between gap-2 rounded px-2 text-left enabled:hover:bg-white/10 aria-pressed:bg-white/10"
            >
              <span className="min-w-0 break-words">{name}</span>
              {id === providers.active && (
                <span className="text-xs text-white/70">Current</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {providers.pending && (
        <p role="status" className="px-2 pt-2 text-xs">
          Finding this episode…
        </p>
      )}
      {providers.error && (
        <p role="alert" className="px-2 pt-2 text-xs text-red-200">
          {providers.error}
        </p>
      )}
    </section>
  );
}
