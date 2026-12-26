import { useState } from "react";

const KEY = "vestra-recent-searches";

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved)
      ? saved
          .filter((row): row is string => typeof row === "string")
          .slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function write(rows: string[]) {
  try {
    if (rows.length) localStorage.setItem(KEY, JSON.stringify(rows));
    else localStorage.removeItem(KEY);
  } catch {
    // Searching works without remembering.
  }
}

/** The last few searches, on this computer only. Off with watch history. */
export function useRecentSearches(enabled: boolean) {
  const [rows, setRows] = useState(read);
  return {
    rows: enabled ? rows : [],
    add: (query: string) => {
      if (!enabled || !query) return;
      const same = query.toLowerCase();
      write(
        [query, ...read().filter((row) => row.toLowerCase() !== same)].slice(
          0,
          5,
        ),
      );
    },
    clear: () => {
      write([]);
      setRows([]);
    },
  };
}
