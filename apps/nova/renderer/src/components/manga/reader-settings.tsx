import {
  ChevronRight,
  Columns2,
  GalleryVertical,
  RectangleVertical,
  MoveVertical,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { PlayerPanel } from "@/components/player/player-panel";
import { isVerticalLayout, type ReaderOptions } from "@/lib/manga-reader";

const LAYOUTS = [
  { value: "single", label: "Single page", icon: RectangleVertical },
  { value: "double", label: "Double page", icon: Columns2 },
  { value: "continuous", label: "Long strip", icon: GalleryVertical },
  { value: "webtoon", label: "Webtoon", icon: MoveVertical },
] as const;
const LAYOUT_HINT = {
  single: "One page at a time.",
  double: "Two pages side by side, like an open book.",
  continuous: "Scroll down through pages with a small gap.",
  webtoon: "Scroll down through pages joined without gaps.",
};
const FITS = [
  { value: "height", label: "Height" },
  { value: "width", label: "Width" },
  { value: "page", label: "Whole page" },
  { value: "original", label: "Original" },
] as const;
const SHORTCUTS = [
  { keys: ["←", "→"], action: "Turn the page" },
  { keys: ["Space"], action: "Next page, or scroll down in a strip" },
  { keys: ["Home", "End"], action: "First or last page" },
  { keys: ["F"], action: "Fullscreen" },
  { keys: ["S"], action: "Reader settings" },
  { keys: ["I"], action: "Hide or show the controls" },
  { keys: ["Click"], action: "Hide or show the controls" },
  { keys: ["Ctrl", "Wheel"], action: "Zoom" },
  { keys: ["2× click"], action: "Reset zoom" },
];

export function ReaderSettings({
  options,
  onChange,
  onReloadChapter,
  onClose,
}: {
  options: ReaderOptions;
  onChange: (value: Partial<ReaderOptions>) => void;
  onReloadChapter?: () => void;
  onClose: () => void;
}) {
  const [shortcuts, setShortcuts] = useState(false);
  const vertical = isVerticalLayout(options.layout);

  if (shortcuts)
    return (
      <PlayerPanel
        label="Reader settings"
        title="Keyboard and mouse"
        page="shortcuts"
        onBack={() => setShortcuts(false)}
      >
        <div className="player-keys">
          <dl>
            {SHORTCUTS.map(({ keys, action }) => (
              <div key={keys.join()}>
                <dt>
                  {keys.map((key) => (
                    <kbd key={key}>{key}</kbd>
                  ))}
                </dt>
                <dd>{action}</dd>
              </div>
            ))}
          </dl>
        </div>
      </PlayerPanel>
    );

  return (
    <PlayerPanel
      label="Reader settings"
      title="Reader settings"
      onClose={onClose}
    >
      <p className="player-note">Remembered for this series.</p>
      <div className="player-form reader-options">
        <Choice
          label="Layout"
          hint={LAYOUT_HINT[options.layout]}
          options={LAYOUTS}
          value={options.layout}
          onChange={(layout) => onChange({ layout })}
        />
        {options.layout === "double" && (
          <label className="reader-switch">
            Show the first page alone
            <input
              type="checkbox"
              role="switch"
              checked={options.firstPageAlone}
              onChange={(event) =>
                onChange({ firstPageAlone: event.target.checked })
              }
            />
          </label>
        )}
        {!vertical && (
          <>
            <Choice
              label="Reading direction"
              options={[
                { value: "ltr", label: "Left to right" },
                { value: "rtl", label: "Right to left" },
              ]}
              value={options.direction}
              onChange={(direction) => onChange({ direction })}
            />
            <Choice
              label="Fit"
              options={FITS}
              value={options.fit}
              onChange={(fit) => onChange({ fit })}
            />
          </>
        )}
        <div>
          <div className="reader-zoom">
            <h3>{vertical ? "Strip width" : "Zoom"}</h3>
            <output>{options.zoom}%</output>
            <button
              type="button"
              disabled={options.zoom === 100}
              onClick={() => onChange({ zoom: 100 })}
            >
              Reset
            </button>
          </div>
          <input
            type="range"
            className="reader-range"
            aria-label="Reader zoom"
            aria-valuetext={`${options.zoom}%`}
            min={50}
            max={200}
            step={5}
            value={options.zoom}
            style={{ "--at": (options.zoom - 50) / 150 } as React.CSSProperties}
            onChange={(event) => onChange({ zoom: Number(event.target.value) })}
          />
        </div>
      </div>
      <button
        type="button"
        className="player-row"
        onClick={() => setShortcuts(true)}
      >
        <span>Keyboard and mouse</span>
        <ChevronRight data-more="" aria-hidden="true" />
      </button>
      {onReloadChapter && (
        <button type="button" className="player-row" onClick={onReloadChapter}>
          <span>Refresh chapter</span>
        </button>
      )}
    </PlayerPanel>
  );
}

function Choice<T extends string>({
  label,
  hint,
  options,
  value,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  options: readonly {
    value: T;
    label: string;
    icon?: typeof Columns2;
  }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label}>
      <h3>{label}</h3>
      <div className="reader-choice">
        {options.map(({ value: option, label: text, icon: Icon }) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            onClick={() => onChange(option)}
          >
            {Icon && <Icon aria-hidden="true" />}
            {text}
          </button>
        ))}
      </div>
      {hint && <p className="player-note">{hint}</p>}
    </div>
  );
}
