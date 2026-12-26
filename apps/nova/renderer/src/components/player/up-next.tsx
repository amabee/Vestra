import { Play } from "lucide-react";

import type { MpvState, NowPlaying } from "@/lib/bridge";

/** How long before the end the card appears, in seconds of viewing. */
const LEAD_SECONDS = 20;
/** Credits followed by less than this are the end of the episode. */
const TAIL_SECONDS = 15;

/**
 * Whether the episode is as good as over.
 *
 * From the credits when nothing comes after them, and otherwise for the last
 * few seconds, so a scene after the credits is never covered or cut short.
 */
export function upNextDue(
  state: Pick<MpvState, "position" | "duration" | "speed" | "ended">,
  skips: NowPlaying["skips"],
) {
  if (state.ended) return true;
  if (state.duration <= 0) return false;
  const left = state.duration - state.position;
  const lead = Math.min(
    LEAD_SECONDS * Math.max(state.speed, 0.25),
    state.duration / 10,
  );
  return (
    left <= lead ||
    skips.some(
      (skip) =>
        skip.kind === "ending" &&
        state.position >= skip.startSeconds &&
        state.duration - skip.endSeconds <= TAIL_SECONDS,
    )
  );
}

export function UpNext({
  next,
  state,
  onPlay,
  onStay,
}: {
  next: NonNullable<NowPlaying["next"]>;
  state: MpvState;
  onPlay: () => void;
  onStay: () => void;
}) {
  const seconds = Math.max(
    0,
    Math.ceil((state.duration - state.position) / Math.max(state.speed, 0.25)),
  );
  return (
    <section className="player-next" aria-label="Up next">
      {next.image ? <img src={next.image} alt="" /> : null}
      <div>
        <p>
          {!next.autoplay || state.ended
            ? "Up next"
            : seconds > 60
              ? "Up next when this ends"
              : `Up next in ${seconds} ${seconds === 1 ? "second" : "seconds"}`}
        </p>
        <h2>{next.name ?? next.label}</h2>
        {next.name ? <p>{next.label}</p> : null}
        <div className="player-next-actions">
          <button type="button" data-main onClick={onPlay}>
            <Play size={15} fill="currentColor" aria-hidden="true" />
            Play now
          </button>
          <button type="button" onClick={onStay}>
            {next.autoplay ? "Cancel" : "Not now"}
          </button>
        </div>
      </div>
    </section>
  );
}
