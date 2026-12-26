import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { PlayerPanel } from "@/components/player/player-panel";
import type { MangaChapter } from "../../../../shared/manga";

export function ChapterPanel({
  chapters,
  current,
  languages,
  scanlators,
  language,
  scanlator,
  onLanguage,
  onScanlator,
  onChoose,
  onClose,
}: {
  chapters: MangaChapter[];
  current: string;
  languages: string[];
  scanlators: string[];
  language: string;
  scanlator: string;
  onLanguage: (value: string) => void;
  onScanlator: (value: string) => void;
  onChoose: (chapter: string, keepOpen?: boolean) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState("");
  const list = useRef<HTMLElement>(null);
  const index = chapters.findIndex((row) => row.id === current);
  const shown = chapters.filter((row) =>
    `${row.title} ${row.chapter}`.toLowerCase().includes(filter.toLowerCase()),
  );

  // Long series open on the chapter being read, not on chapter one.
  useEffect(() => {
    const nav = list.current;
    const row = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (nav && row)
      nav.scrollTop =
        row.offsetTop -
        nav.offsetTop -
        (nav.clientHeight - row.offsetHeight) / 2;
  }, [current]);

  return (
    <div id="reader-chapters" data-reader-chrome className="reader-chapters">
      <PlayerPanel label="Chapters" title="Chapters" onClose={onClose}>
        <div className="player-form">
          <div className="reader-steps">
            <button
              type="button"
              aria-label="Previous chapter"
              disabled={index <= 0}
              onClick={() => onChoose(chapters[index - 1]!.id, true)}
            >
              <ChevronLeft aria-hidden="true" /> Previous
            </button>
            <button
              type="button"
              aria-label="Next chapter"
              disabled={index < 0 || index === chapters.length - 1}
              onClick={() => onChoose(chapters[index + 1]!.id, true)}
            >
              Next <ChevronRight aria-hidden="true" />
            </button>
          </div>
          <input
            aria-label="Find chapter"
            placeholder={`Find in ${chapters.length} ${chapters.length === 1 ? "chapter" : "chapters"}`}
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          {(languages.length > 1 || scanlators.length > 1) && (
            <div className="reader-pair">
              {languages.length > 1 && (
                <select
                  aria-label="Language"
                  value={language}
                  onChange={(event) => onLanguage(event.target.value)}
                >
                  <option value="">All languages</option>
                  {languages.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              )}
              {scanlators.length > 1 && (
                <select
                  aria-label="Scanlator"
                  value={scanlator}
                  onChange={(event) => onScanlator(event.target.value)}
                >
                  <option value="">All scanlators</option>
                  {scanlators.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>
        <nav ref={list} aria-label="Chapters">
          {shown.map((row) => {
            // Only worth a line where the list actually mixes them.
            const detail = [
              languages.length > 1 && row.language,
              scanlators.length > 1 && row.scanlator,
            ]
              .filter(Boolean)
              .join(", ");
            return (
              <button
                key={row.id}
                type="button"
                className="player-row"
                aria-current={row.id === current ? "true" : undefined}
                onClick={() => onChoose(row.id)}
              >
                <span>
                  {row.title || `Chapter ${row.chapter}`}
                  {detail && <small>{detail}</small>}
                </span>
                {row.id === current && <Check aria-hidden="true" />}
              </button>
            );
          })}
          {!shown.length && (
            <p className="player-note">No chapter matches “{filter}”.</p>
          )}
        </nav>
      </PlayerPanel>
    </div>
  );
}
