import type { ReactNode } from "react";

import "./player.css";

/** A full screen message in place of the video, such as a playback problem. */
export function PlayerMessage({
  title,
  children,
  actions,
  alert = true,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  alert?: boolean;
}) {
  return (
    <div className="player player-message" role={alert ? "alert" : undefined}>
      <div>
        <h2>{title}</h2>
        {children}
        {actions ? <div className="player-actions">{actions}</div> : null}
      </div>
    </div>
  );
}
