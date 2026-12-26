import { useEffect, useMemo, useState, type RefObject } from "react";

import type { MpvState } from "@/lib/bridge";

/** What the controls need from whichever engine is playing. */
export interface Transport {
  play: () => void;
  pause: () => void;
  seek: (seconds: number) => void;
  /** A step from the engine's own clock, so quick presses add up. */
  seekBy: (delta: number) => void;
  setVolume: (value: number) => void;
  setMuted: (muted: boolean) => void;
  setSpeed: (speed: number) => void;
}

export const EMPTY_STATE: MpvState = {
  running: false,
  idle: true,
  paused: true,
  position: 0,
  duration: 0,
  volume: 1,
  muted: false,
  speed: 1,
  subtitleDelay: 0,
  subtitleScale: 1,
  ended: false,
  tracks: [],
  chapters: [],
  subtitleVisible: true,
  error: null,
  subtitleError: null,
};

const EVENTS = [
  "loadstart",
  "loadedmetadata",
  "canplay",
  "playing",
  "play",
  "pause",
  "waiting",
  "timeupdate",
  "seeking",
  "seeked",
  "durationchange",
  "volumechange",
  "ratechange",
  "ended",
] as const;

/** The built-in `<video>`, described the way mpv describes itself. */
export function useVideoElement(
  ref: RefObject<HTMLVideoElement | null>,
  active: boolean,
  sessionId: number,
): { state: MpvState; transport: Transport } {
  const [state, setState] = useState(EMPTY_STATE);

  useEffect(() => {
    const video = ref.current;
    if (!active || !video) return;

    const read = () =>
      setState({
        ...EMPTY_STATE,
        running: true,
        idle: false,
        loading: video.readyState < HTMLMediaElement.HAVE_METADATA,
        buffering:
          !video.paused &&
          video.readyState >= HTMLMediaElement.HAVE_METADATA &&
          video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA &&
          !video.ended,
        paused: video.paused,
        position: video.currentTime,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        volume: video.volume,
        muted: video.muted,
        speed: video.playbackRate,
        ended: video.ended,
      });

    for (const name of EVENTS) video.addEventListener(name, read);
    read();
    return () => {
      for (const name of EVENTS) video.removeEventListener(name, read);
    };
  }, [ref, active, sessionId]);

  const transport = useMemo<Transport>(() => {
    const change = (apply: (video: HTMLVideoElement) => void) => {
      if (ref.current) apply(ref.current);
    };
    return {
      play: () => change((video) => void video.play().catch(() => undefined)),
      pause: () => change((video) => video.pause()),
      seek: (seconds) => change((video) => (video.currentTime = seconds)),
      seekBy: (delta) => change((video) => (video.currentTime += delta)),
      setVolume: (value) => change((video) => (video.volume = value)),
      setMuted: (muted) => change((video) => (video.muted = muted)),
      setSpeed: (speed) => change((video) => (video.playbackRate = speed)),
    };
  }, [ref]);

  return { state, transport };
}
