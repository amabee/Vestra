import { mediaKey } from "@vestra/types";
import { useSearchParams } from "react-router";

import {
  EntryList,
  Notice,
  Page,
  PageHeader,
  SectionRule,
} from "@/components/layout/page";
import { useLibrary, useSearch } from "@/lib/queries";

/* =============================================================================
 * Search
 * ========================================================================== */

export function SearchRoute() {
  const [params] = useSearchParams();
  const query = params.get("q") ?? "";

  const { data, isPending, error } = useSearch(query);
  const { data: files = [] } = useLibrary();

  const owned = new Set(
    files.flatMap((file) =>
      file.matchedRef ? [mediaKey(file.matchedRef)] : [],
    ),
  );

  const groups = data?.groups ?? [];
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <Page>
      <PageHeader
        eyebrow={total > 0 ? `${total} results` : "Search"}
        title={query ? `“${query}”` : "Search"}
        lead={
          query
            ? undefined
            : "Type in the bar above to search every configured source at once."
        }
      />

      {!query ? null : isPending ? (
        <section className="mt-10">
          <EntryList items={[]} pending />
        </section>
      ) : error ? (
        <section className="mt-10">
          <Notice title="Search failed" body={(error as Error).message} />
        </section>
      ) : total === 0 ? (
        <section className="mt-10">
          <Notice
            title="Nothing found"
            body="No configured source returned a match."
          />
        </section>
      ) : (
        groups.map((group) => (
          <section key={group.source} className="mt-10">
            <SectionRule
              label={group.source}
              count={group.items.length}
              trailing={
                group.error ? (
                  <span className="meta text-error">unavailable</span>
                ) : null
              }
            />
            <EntryList items={group.items} ownedKeys={owned} />
          </section>
        ))
      )}
    </Page>
  );
}
