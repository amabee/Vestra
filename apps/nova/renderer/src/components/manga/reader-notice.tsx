import type { ReactNode } from "react";

/** Takes the place of the pages while there is nothing to read yet. */
export function ReaderNotice({
  title,
  children,
  actions,
  role,
}: {
  title?: string;
  children: ReactNode;
  actions?: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div data-reader-notice className="reader-notice">
      <div role={role}>
        {role === "status" && <i className="reader-spinner" />}
        {title && <h3>{title}</h3>}
        <p>{children}</p>
        {actions && <div className="player-actions">{actions}</div>}
      </div>
    </div>
  );
}
