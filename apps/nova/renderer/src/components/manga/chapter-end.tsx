import { chapterName, missingBetween } from "@/lib/manga-reader";
import type { MangaChapter } from "../../../../shared/manga";

/** What follows the last page: the next chapter, or that there is none. */
export function ChapterEnd({
  chapter,
  next,
  mixedLanguages,
  onNext,
  onChoose,
  onLeave,
  leaveLabel,
  onChangeSource,
}: {
  chapter: MangaChapter;
  next: MangaChapter | null;
  /** The list holds several languages, so a gap may exist in just one. */
  mixedLanguages: boolean;
  onNext: () => void;
  onChoose: () => void;
  onLeave: () => void;
  leaveLabel: string;
  onChangeSource?: () => void;
}) {
  const missing = next && missingBetween(chapter, next);
  return (
    <section className="reader-end" data-reader-end aria-label="End of chapter">
      <h3>
        {next
          ? `You finished ${chapterName(chapter)}`
          : "You have read the latest chapter"}
      </h3>
      <p>
        {next
          ? `Next is ${chapterName(next)}${next.language === chapter.language ? "" : ", in another language"}.`
          : `Nothing comes after ${chapterName(chapter)} in this list yet.`}
      </p>
      {missing && (
        <p>
          {missing} {missing.includes(" to ") ? "are" : "is"}{" "}
          {mixedLanguages
            ? "not listed in this language."
            : "missing from this list."}
        </p>
      )}
      <div className="player-actions">
        {next ? (
          <button type="button" data-main="" onClick={onNext}>
            Read next chapter
          </button>
        ) : (
          <button type="button" data-main="" onClick={onLeave}>
            Back to {leaveLabel}
          </button>
        )}
        <button type="button" onClick={onChoose}>
          Choose chapter
        </button>
        {(missing || !next) && onChangeSource && (
          <button type="button" onClick={onChangeSource}>
            Change source
          </button>
        )}
      </div>
    </section>
  );
}
