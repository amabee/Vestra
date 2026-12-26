import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { PERMISSION_DESCRIPTORS } from "@vestra/extension-host/permissions";
import { useState } from "react";
import { ExtensionArtwork } from "@/components/extensions/extension-artwork";
import { installCandidate } from "@/components/extensions/install-review";
import { Dialog } from "@/components/ui/dialog";
import { bridge, type BrowseEntry } from "@/lib/bridge";
import type { ExtensionReview } from "../../../../shared/extensions";
import {
  entryKey,
  installedFor,
  languageName,
  offersByLanguage,
  offersFor,
  offersIn,
  type SourceWant,
  type Want,
} from "./suggest";
import { useInstalledIds } from "./use-setup";

const LABELS: Record<SourceWant, string> = {
  anime: "Anime",
  manga: "Manga",
  screen: "Films and TV",
};

/** What a source asks for, whichever kind of extension it is. */
function asks(review: ExtensionReview) {
  return review.kind === "sdk"
    ? {
        hosts: review.plan.hosts,
        permissions: review.plan.requested,
        warnings: review.plan.warnings,
      }
    : { hosts: review.plan.hosts, permissions: [], warnings: [] };
}

/** The shortest address is the site itself; the rest serve its pictures. */
function reaches(hosts: readonly string[]) {
  const [site] = hosts.toSorted((a, b) => a.length - b.length);
  if (!site) return "Does not connect to any website.";
  const more = hosts.length - 1;
  return more
    ? `Connects to ${site} and ${more} more.`
    : `Connects to ${site}.`;
}

/**
 * One suggested source for each thing that was picked.
 *
 * Suggestions are checked before they are offered, so what they may reach is
 * on screen before the button that agrees to it.
 */
export function SourceStep({
  wants,
  onBack,
  onSkip,
  onDone,
}: {
  wants: readonly Want[];
  onBack: () => void;
  onSkip: () => void;
  onDone: () => void;
}) {
  const cache = useQueryClient();
  const kinds = wants.filter((want): want is SourceWant => want !== "files");
  const browse = useQuery({
    queryKey: ["extensions", "browse", "offers"],
    queryFn: () => bridge.extensions.browse(),
    enabled: kinds.length > 0,
    staleTime: 60000,
    retry: false,
  });
  const installed = useInstalledIds();
  const entries = browse.data?.entries ?? [];
  const languages = [
    ...new Set(
      kinds.flatMap((want) =>
        offersFor(entries, want).map((entry) => entry.lang),
      ),
    ),
  ]
    .filter((code) => code !== "multi")
    .toSorted((a, b) => languageName(a).localeCompare(languageName(b)));
  const [chosenLanguage, setLanguage] = useState<string | null>(null);
  const system = navigator.language.split("-")[0]!;
  const language =
    chosenLanguage ?? (languages.includes(system) ? system : "en");
  // Undefined takes the suggestion. Null means none, on purpose.
  const [choices, setChoices] = useState<
    Partial<Record<SourceWant, string | null>>
  >({});
  const [choosing, setChoosing] = useState<SourceWant | null>(null);

  const rows = kinds.map((want) => {
    const offers = offersFor(entries, want);
    const choice = choices[want];
    return {
      want,
      offers,
      have: installedFor(entries, want, installed.data ?? []),
      declined: choice === null,
      entry:
        choice === null
          ? undefined
          : (offers.find((entry) => entryKey(entry) === choice) ??
            offersIn(offers, want, language)[0]),
    };
  });
  const adding = rows.flatMap(({ have, entry }) =>
    entry && !have ? [entry] : [],
  );
  const planKey = (entry: BrowseEntry) => [
    "first-run",
    "plan",
    entryKey(entry),
  ];
  const plans = useQueries({
    queries: adding.map((entry) => ({
      queryKey: planKey(entry),
      queryFn: () => bridge.extensions.prepare(installCandidate(entry)),
      enabled: !installed.isPending,
      staleTime: Infinity,
      retry: false,
    })),
  });
  const planOf = (entry: BrowseEntry) =>
    plans[adding.findIndex((row) => row === entry)];

  const [failures, setFailures] = useState<Record<string, string>>({});
  const install = useMutation({
    mutationFn: async () => {
      const failed: Record<string, string> = {};
      // One at a time: installing an extension reloads the ones before it.
      for (const [index, entry] of adding.entries()) {
        const review = plans[index]?.data;
        if (!review) continue;
        try {
          if (review.kind === "provider")
            await bridge.sources.applyRemote(
              review.plan.token,
              review.plan.hosts,
            );
          else
            await bridge.extensions.install({
              candidate: review.plan.candidate,
              granted: [...review.plan.requested],
            });
        } catch (error) {
          failed[entryKey(entry)] =
            error instanceof Error ? error.message : String(error);
          // Some approvals work once, so another try needs a fresh one.
          void cache.invalidateQueries({ queryKey: planKey(entry) });
        }
      }
      setFailures(failed);
      await cache.invalidateQueries({ queryKey: ["extensions"] });
      return Object.keys(failed).length === 0;
    },
    onSuccess: (everything) => {
      if (everything) onDone();
    },
  });

  const folders = useQuery({
    queryKey: ["library-folders"],
    queryFn: () => bridge.library.folders(),
    enabled: wants.includes("files"),
  });
  const pick = useMutation({
    mutationFn: () => bridge.library.pickFolder(),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["library-folders"] }),
  });

  const ready = plans.filter((plan) => plan.data);
  const reviews = ready.map((plan) => asks(plan.data!));
  const hosts = [...new Set(reviews.flatMap((row) => row.hosts))];
  const permissions = [...new Set(reviews.flatMap((row) => row.permissions))];
  const warnings = [...new Set(reviews.flatMap((row) => row.warnings))];
  const checking =
    kinds.length > 0 &&
    (browse.isPending ||
      installed.isPending ||
      plans.some((plan) => plan.isPending));
  const unavailable =
    kinds.length > 0 && (browse.isError || (!!browse.data && !entries.length));
  const busy = install.isPending;
  const failedSome = Object.keys(failures).length > 0;

  return (
    <>
      <div className="setup-main">
        {languages.length > 1 && (
          <label className="setup-language">
            Show sources in
            <select
              className="select"
              value={language}
              disabled={busy}
              onChange={(event) => {
                setLanguage(event.target.value);
                setChoices({});
              }}
            >
              {languages.map((code) => (
                <option key={code} value={code}>
                  {languageName(code)}
                </option>
              ))}
            </select>
          </label>
        )}
        <ul className="setup-panel">
          {unavailable ? (
            <li className="setup-row" role="alert">
              <div className="ui-copy">
                <strong>The list of sources did not load</strong>
                <span>
                  Check your connection. You can also start without one and add
                  it later.
                </span>
              </div>
              <button
                type="button"
                className="btn"
                disabled={browse.isFetching}
                onClick={() => void browse.refetch()}
              >
                {browse.isFetching ? "Trying…" : "Try again"}
              </button>
            </li>
          ) : (
            rows.map(({ want, have, entry, declined, offers }) => {
              const plan = entry && !have ? planOf(entry) : undefined;
              const failure = entry && failures[entryKey(entry)];
              return (
                <li key={want} className="setup-row">
                  <span className="setup-kind">{LABELS[want]}</span>
                  <div className="ui-copy">
                    {browse.isPending || installed.isPending ? (
                      <span role="status">Finding a source…</span>
                    ) : have ? (
                      <>
                        <strong>{have.name}</strong>
                        <span>Added.</span>
                      </>
                    ) : entry ? (
                      <>
                        <strong>{entry.name}</strong>
                        <span>
                          {languageName(entry.lang)}.
                          {plan?.data && ` ${reaches(asks(plan.data).hosts)}`}
                        </span>
                      </>
                    ) : (
                      <span>
                        {declined
                          ? "None for now. You can add one from Extensions."
                          : `Nothing suggested in ${languageName(language)} yet. Try another language.`}
                      </span>
                    )}
                    {(failure || plan?.error) && (
                      <span role="alert" className="setup-error">
                        {failure
                          ? `It could not be added. ${failure}`
                          : "It could not be checked, so it will not be added."}{" "}
                        {!failure && (
                          <button
                            type="button"
                            className="cine-link"
                            onClick={() => void plan?.refetch()}
                          >
                            Check again
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                  {!have && offers.length > 0 && (
                    <button
                      type="button"
                      className="btn"
                      aria-label={`Choose another source for ${LABELS[want]}`}
                      disabled={busy}
                      onClick={() => setChoosing(want)}
                    >
                      Choose another
                    </button>
                  )}
                </li>
              );
            })
          )}
          {wants.includes("files") && (
            <li className="setup-row">
              <span className="setup-kind">My own files</span>
              <div className="ui-copy">
                {folders.data?.length ? (
                  folders.data.map((folder) => (
                    <strong key={folder.id}>{folder.path}</strong>
                  ))
                ) : (
                  <span>Choose the folder that holds your videos.</span>
                )}
                {pick.error && (
                  <span role="alert" className="setup-error">
                    {pick.error.message}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="btn"
                disabled={pick.isPending || busy}
                onClick={() => pick.mutate()}
              >
                {folders.data?.length ? "Add another" : "Choose folder"}
              </button>
            </li>
          )}
        </ul>
        {ready.length > 0 && (
          <section className="setup-panel setup-access">
            <h2>
              {ready.length === 1 ? "What it can do" : "What they can do"}
            </h2>
            <p>
              {hosts.length
                ? `Connect to ${hosts.join(", ")}.`
                : "Nothing outside Vestra."}
              {permissions
                .filter((name) => name !== "network")
                .map((name) => ` ${PERMISSION_DESCRIPTORS[name].title}.`)}
              {permissions.every((name) => name.startsWith("network")) &&
                " No access to your files, lists or accounts."}
            </p>
            {(permissions.length > 0 || warnings.length > 0) && (
              <details className="ui-more">
                <summary>What you are agreeing to</summary>
                <ul>
                  {permissions.map((name) => (
                    <li key={name}>
                      <strong>{PERMISSION_DESCRIPTORS[name].title}.</strong>{" "}
                      {PERMISSION_DESCRIPTORS[name].risk}
                    </li>
                  ))}
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}
      </div>
      <footer className="setup-foot">
        <button
          type="button"
          className="cine-pill"
          disabled={busy || checking}
          onClick={() => (ready.length ? install.mutate() : onDone())}
        >
          {busy
            ? "Adding…"
            : checking
              ? "Checking…"
              : !ready.length
                ? "Continue"
                : failedSome
                  ? "Try again"
                  : ready.length === 1
                    ? "Add it and continue"
                    : ready.length === 2
                      ? "Add both and continue"
                      : `Add all ${ready.length} and continue`}
        </button>
        <button
          type="button"
          className="setup-quiet"
          disabled={busy}
          onClick={onBack}
        >
          Back
        </button>
        {(ready.length > 0 || checking) && (
          <button
            type="button"
            className="setup-quiet"
            disabled={busy}
            onClick={onSkip}
          >
            {failedSome ? "Continue without it" : "Skip for now"}
          </button>
        )}
      </footer>
      {choosing && (
        <ChooseSource
          label={LABELS[choosing]}
          offers={offersByLanguage(
            offersFor(entries, choosing),
            choosing,
            language,
          )}
          onClose={() => setChoosing(null)}
          onChoose={(key) => {
            setChoices((current) => ({ ...current, [choosing]: key }));
            setFailures({});
            setChoosing(null);
          }}
        />
      )}
    </>
  );
}

function ChooseSource({
  label,
  offers,
  onChoose,
  onClose,
}: {
  label: string;
  offers: BrowseEntry[];
  onChoose: (key: string | null) => void;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={`Sources for ${label}`}
      closeLabel="Close"
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => onChoose(null)}
        >
          None for now
        </button>
      }
    >
      <ul className="setup-choices">
        {offers.map((entry) => (
          <li key={entryKey(entry)}>
            <button type="button" onClick={() => onChoose(entryKey(entry))}>
              <ExtensionArtwork name={entry.name} icon={entry.icon} />
              <span className="ui-copy">
                <span className="ui-label">{entry.name}</span>
                <span className="ui-hint">{languageName(entry.lang)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
