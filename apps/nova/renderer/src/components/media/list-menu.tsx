import { Check, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { WatchlistStatus } from "@vestra/types";

import { MoreMenu } from "@/components/ui/more-menu";
import { animeListLabels } from "./anime-hub-model";

/** Puts a title in the user's list, moves it, or takes it out again. */
export function ListMenu({
  status,
  busy,
  onChange,
  children,
}: {
  /** Undefined when the title is not in the list. */
  status?: WatchlistStatus;
  busy: boolean;
  /** Null removes the title. */
  onChange: (status: WatchlistStatus | null) => void;
  children?: ReactNode;
}) {
  return (
    <MoreMenu
      label={
        status ? `In your list: ${animeListLabels[status]}` : "Add to your list"
      }
      icon={
        status ? (
          <Check size={21} aria-hidden="true" />
        ) : (
          <Plus size={21} aria-hidden="true" />
        )
      }
    >
      {(Object.entries(animeListLabels) as [WatchlistStatus, string][]).map(
        ([value, label]) => (
          <button
            key={value}
            type="button"
            data-close
            aria-pressed={status === value}
            disabled={busy}
            onClick={() => onChange(value)}
          >
            <Check
              size={16}
              aria-hidden="true"
              className={status === value ? "" : "opacity-0"}
            />
            {label}
          </button>
        ),
      )}
      {status && (
        <button
          type="button"
          data-close
          disabled={busy}
          onClick={() => onChange(null)}
        >
          <Trash2 size={16} aria-hidden="true" />
          Remove from your list
        </button>
      )}
      {children}
    </MoreMenu>
  );
}
