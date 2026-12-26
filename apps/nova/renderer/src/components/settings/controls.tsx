import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { SettingsGroupContext, useSettingMatch } from "./search";

/** A titled panel of rows. While searching, a panel without a match is hidden. */
export function SettingsGroup({
  title,
  note,
  actions,
  children,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const section = useContext(SettingsGroupContext);
  return (
    <SettingsGroupContext.Provider value={`${section} ${title}`}>
      <section className="settings-group">
        <GroupHead title={title} note={note} actions={actions} />
        <div className="settings-panel">{children}</div>
      </section>
    </SettingsGroupContext.Provider>
  );
}

/** A panel that is one thing, such as an account or a list of folders. */
export function SettingsBlock({
  id,
  title,
  note,
  keywords = "",
  actions,
  children,
}: {
  id?: string;
  title: string;
  note?: ReactNode;
  keywords?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (!useSettingMatch(title, keywords)) return null;
  return (
    <section
      id={id}
      className="settings-group"
      aria-label={title}
      data-settings-match
    >
      <GroupHead title={title} note={note} actions={actions} />
      <div className="settings-panel" data-padded>
        {children}
      </div>
    </section>
  );
}

function GroupHead({
  title,
  note,
  actions,
}: {
  title: string;
  note?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="settings-group-head">
      <div>
        <h3>{title}</h3>
        {note && <p>{note}</p>}
      </div>
      {actions && <div className="settings-actions">{actions}</div>}
    </header>
  );
}

export function SettingRow({
  label,
  description,
  children,
  wide,
}: {
  label: string;
  description?: ReactNode;
  children: ReactNode;
  /** Puts the control under the text, for controls that need the room. */
  wide?: boolean;
}) {
  if (
    !useSettingMatch(label, typeof description === "string" ? description : "")
  )
    return null;
  return (
    <div className="settings-row" data-wide={wide || undefined}>
      <RowText label={label} description={description} />
      <div className="settings-control">{children}</div>
    </div>
  );
}

function RowText({
  label,
  description,
}: {
  label: string;
  description?: ReactNode;
}) {
  return (
    <span className="settings-copy">
      <span className="settings-label">{label}</span>
      {description && <span className="settings-hint">{description}</span>}
    </span>
  );
}

export function ToggleRow({
  label,
  description,
  checked,
  disabled,
  change,
}: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  change: (value: boolean) => void;
}) {
  if (!useSettingMatch(label, description)) return null;
  return (
    <label className="settings-row">
      <RowText label={label} description={description} />
      <input
        className="settings-switch"
        aria-label={label}
        role="switch"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => change(event.target.checked)}
      />
    </label>
  );
}

type Option<T> = readonly [value: T, label: string];

export function SelectRow<T extends string | number>({
  label,
  description,
  value,
  options,
  change,
}: {
  label: string;
  description?: string;
  value: T;
  options: readonly Option<T>[];
  change: (value: T) => void;
}) {
  return (
    <SettingRow label={label} description={description}>
      <select
        aria-label={label}
        className="select"
        value={value}
        onChange={(event) => {
          const next = options.find(
            ([option]) => String(option) === event.target.value,
          );
          if (next) change(next[0]);
        }}
      >
        {options.map(([option, name]) => (
          <option key={option} value={option}>
            {name}
          </option>
        ))}
      </select>
    </SettingRow>
  );
}

/** A few short choices, all visible at once. */
export function ChoiceRow<T extends string>({
  label,
  description,
  value,
  options,
  change,
}: {
  label: string;
  description?: string;
  value: T;
  options: readonly Option<T>[];
  change: (value: T) => void;
}) {
  return (
    <SettingRow label={label} description={description}>
      <div className="settings-choice" role="group" aria-label={label}>
        {options.map(([option, name]) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => {
              if (value !== option) change(option);
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </SettingRow>
  );
}

/**
 * Follows a drag straight away and saves once it settles, so moving a slider
 * does not write the settings file at every step.
 */
function useSettled<T>(value: T, commit: (value: T) => void) {
  const [draft, setDraft] = useState<{ value: T } | null>(null);
  const waiting = useRef<{ value: T; timer: number } | null>(null);
  const latest = useRef(commit);
  latest.current = commit;
  const flush = () => {
    if (!waiting.current) return;
    clearTimeout(waiting.current.timer);
    const { value: next } = waiting.current;
    waiting.current = null;
    latest.current(next);
  };
  useEffect(() => flush, []);
  return [
    draft ? draft.value : value,
    (next: T) => {
      if (waiting.current) clearTimeout(waiting.current.timer);
      setDraft({ value: next });
      waiting.current = {
        value: next,
        timer: window.setTimeout(() => {
          flush();
          setDraft(null);
        }, 140),
      };
    },
  ] as const;
}

export function PercentRow({
  label,
  description,
  value,
  change,
}: {
  label: string;
  description?: string;
  value: number;
  change: (value: number) => void;
}) {
  const [shown, set] = useSettled(value, change);
  return (
    <SettingRow label={label} description={description}>
      <div className="settings-range">
        <input
          aria-label={label}
          type="range"
          min="0"
          max="1"
          step="0.05"
          value={shown}
          style={{ "--fill": `${shown * 100}%` } as React.CSSProperties}
          onChange={(event) => set(Number(event.target.value))}
        />
        <output>{Math.round(shown * 100)}%</output>
      </div>
    </SettingRow>
  );
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export function ColorRow({
  label,
  description,
  value,
  fallback,
  change,
  reset,
}: {
  label: string;
  description?: string;
  value: string | null;
  fallback: string;
  change: (value: string) => void;
  reset: () => void;
}) {
  const [shown, set] = useSettled(value ?? fallback, change);
  const [typed, setTyped] = useState<string | null>(null);
  const invalid = typed !== null && !HEX.test(typed);
  const help = useId();
  return (
    <SettingRow label={label} description={description}>
      <div className="settings-color">
        {value && (
          <button
            type="button"
            className="settings-link"
            aria-label={`Reset ${label.toLowerCase()}`}
            onClick={reset}
          >
            Reset
          </button>
        )}
        <input
          aria-label={`${label} picker`}
          type="color"
          value={shown}
          onChange={(event) => set(event.target.value)}
        />
        <input
          className="input"
          aria-label={`${label} hex`}
          aria-invalid={invalid}
          aria-describedby={invalid ? help : undefined}
          spellCheck={false}
          maxLength={7}
          value={typed ?? shown}
          onChange={(event) => {
            setTyped(event.target.value);
            if (HEX.test(event.target.value)) change(event.target.value);
          }}
          onBlur={() => setTyped(null)}
        />
        {invalid && (
          <span id={help} className="settings-error">
            Use six digits, like #1f6f5c
          </span>
        )}
      </div>
    </SettingRow>
  );
}

export function TextRow({
  label,
  description,
  value,
  change,
}: {
  label: string;
  description?: string;
  value: string;
  change: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const changed = !!draft.trim() && draft.trim() !== value;
  return (
    <SettingRow label={label} description={description}>
      <form
        className="settings-inline-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) change(draft.trim());
        }}
      >
        <input
          aria-label={label}
          required
          maxLength={100}
          className="input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        <button type="submit" className="btn" disabled={!changed}>
          Save
        </button>
      </form>
    </SettingRow>
  );
}
