import type { ReactNode } from "react";
import { ExtensionArtwork } from "./extension-artwork";

/** One installed extension: what it is, whether it works, and its switch. */
export function ExtensionRow({
  name,
  icon,
  version,
  description,
  problem,
  enabled,
  switching,
  onSwitch,
  update,
  menu,
  details,
}: {
  name: string;
  icon?: string;
  version?: string;
  description: string;
  /** Something the person should know. Shown in place of the description. */
  problem?: string;
  enabled: boolean;
  switching: boolean;
  onSwitch: (enabled: boolean) => void;
  update?: ReactNode;
  menu: ReactNode;
  details: ReactNode;
}) {
  return (
    <li className="extension-row" data-off={!enabled || undefined}>
      <ExtensionArtwork name={name} icon={icon} />
      <div className="ui-copy">
        <h4 className="ui-label">
          {name}
          {version && <span className="ui-tag">{version}</span>}
        </h4>
        {problem ? (
          <p className="ui-warning">{problem}</p>
        ) : (
          <p className="ui-hint extension-summary">{description}</p>
        )}
        <details className="ui-more">
          <summary>Details</summary>
          <dl className="extension-facts">{details}</dl>
        </details>
      </div>
      <div className="extension-controls">
        {update}
        <input
          type="checkbox"
          role="switch"
          className="ui-switch"
          aria-label={`Turn on ${name}`}
          title={enabled ? "Turn off" : "Turn on"}
          checked={enabled}
          disabled={switching}
          onChange={(event) => onSwitch(event.target.checked)}
        />
        {menu}
      </div>
    </li>
  );
}

export function ExtensionFact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd data-selectable>{children}</dd>
    </div>
  );
}

export function ExtensionRowsLoading() {
  return (
    <div role="status" className="ui-panel extension-loading">
      <span className="sr-only">Loading extensions…</span>
      <i />
      <i />
      <i />
    </div>
  );
}
