import { useEffect, useState } from "react";

import { bridge, type MpvState, type NowPlaying } from "@/lib/bridge";

import { AppearanceController } from "../chrome/appearance";
import { PlayerControls } from "./player-controls";
import { EMPTY_STATE, type Transport } from "./use-video-element";

const quietly = (work: Promise<unknown>) => void work.catch(() => undefined);

const MPV: Transport = {
  play: () => quietly(bridge.mpv.play()),
  pause: () => quietly(bridge.mpv.pause()),
  seek: (seconds) => quietly(bridge.mpv.seek(seconds)),
  seekBy: (delta) => quietly(bridge.mpv.seekBy(delta)),
  setVolume: (value) => quietly(bridge.mpv.setVolume(value)),
  setMuted: (muted) => quietly(bridge.mpv.setMuted(muted)),
  setSpeed: (speed) => quietly(bridge.mpv.setSpeed(speed)),
};

/**
 * The controls window.
 *
 * Rendered in a transparent window above mpv's video surface, which is what
 * lets the controls sit over the picture and fade away. The video is never
 * resized to make room for them. State arrives over the bridge, and anything
 * that needs the queue is sent back over it.
 */
export function PlayerChrome() {
  const [mpv, setMpv] = useState<MpvState>(EMPTY_STATE);
  const [nowPlaying, setNowPlaying] = useState<NowPlaying | null>(null);

  useEffect(() => {
    const stop = bridge.mpv.onState(setMpv);
    void bridge.mpv
      .subscribe()
      .then(setMpv)
      .catch(() => undefined);
    return stop;
  }, []);

  useEffect(() => {
    const stop = bridge.player.onNowPlaying(setNowPlaying);
    void bridge.player
      .getNowPlaying()
      .then(setNowPlaying)
      .catch(() => undefined);
    return stop;
  }, []);

  /*
    Kept live even while the controls are faded: nothing beneath this window is
    interactive during playback, and staying live is what lets a click on the
    picture bring the application back to the foreground.
  */
  useEffect(() => {
    quietly(bridge.player.setInteractive(true));
  }, []);

  return (
    <>
      <AppearanceController />
      <PlayerControls
        separateWindow
        state={mpv}
        nowPlaying={nowPlaying}
        transport={MPV}
        onCommand={(command) => quietly(bridge.player.send(command))}
        onChooseProvider={(choice) =>
          quietly(bridge.player.setAnimeProvider(choice))
        }
      />
    </>
  );
}
