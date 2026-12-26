import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FolderOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Link } from "react-router";
import { PERMISSION_DESCRIPTORS } from "@vestra/extension-host/permissions";
import {
  extensionSupport,
  extensionTypeSchema,
  healthOf,
} from "@vestra/provider-sdk/marketplace";
import type { ExtensionUpdateReview } from "../../../shared/extension-updates";
import {
  PlaybackFailure,
  playbackIssue,
} from "../../../shared/playback-errors";
import type { RemoteSourcePlan } from "../../../shared/sources";
import {
  ExtensionArtwork,
  extensionDescription,
} from "@/components/extensions/extension-artwork";
import {
  ExtensionFact,
  ExtensionRow,
  ExtensionRowsLoading,
} from "@/components/extensions/extension-row";
import { ProviderExtensions } from "@/components/extensions/provider-extensions";
import { RemoteSourceReview } from "@/components/sources/remote-source";
import { Dialog } from "@/components/ui/dialog";
import { MoreMenu } from "@/components/ui/more-menu";
import {
  bridge,
  type BrowseEntry,
  type InstallCandidate,
  type InstallPlan,
} from "@/lib/bridge";
import {
  extensionKinds,
  matchesExtensionCategory,
  type CategorizedExtension,
} from "@/lib/extension-category";
import "@/styles/controls.css";
import "./extensions.css";

/** Matches the marker the main process puts on a folder install. */
const LOCAL_UNPACKED = "local:unpacked";

/** The folder a manifest path sits in, for either path separator. */
function folderOf(manifestPath: string): string {
  const cut = Math.max(
    manifestPath.lastIndexOf("\\"),
    manifestPath.lastIndexOf("/"),
  );
  return cut > 0 ? manifestPath.slice(0, cut) : manifestPath;
}

const CATEGORIES = [
  ["onlinestream-provider", "Anime"],
  ["manga-provider", "Manga"],
  ["movie", "Films"],
  ["tv", "TV shows"],
  ["plugin", "Plugins"],
  ["other", "Other"],
] as const;

/** Each entry goes under the first heading it fits, so none shows up twice. */
function splitByKind<T extends CategorizedExtension>(entries: T[]) {
  const labelOf = (entry: T) => {
    if (matchesExtensionCategory(entry, "plugin")) return "Plugins";
    if (entry.type === "onlinestream-provider") return "Anime";
    if (entry.type === "manga-provider") return "Manga";
    return extensionKinds(entry).some(
      (kind) => kind === "movie" || kind === "tv",
    )
      ? "Films and TV shows"
      : "Other";
  };
  return ["Anime", "Manga", "Films and TV shows", "Plugins", "Other"].flatMap(
    (label) => {
      const items = entries.filter((entry) => labelOf(entry) === label);
      return items.length ? [{ label, items }] : [];
    },
  );
}

const plural = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * Extensions.
 *
 * The runtime for these has existed for a while — isolates, content-addressed
 * installs, brokered network — with no way to install one. This is that
 * surface: point the app at a registry, look at what a listing asks for, and
 * decide.
 *
 * Extension payloads are downloaded after review. New profiles start with the
 * Vestra catalogue; users control the saved registry list.
 *
 * Types Vestra will not run are still listed, with the reason, and cannot be
 * installed. Hiding them would suggest the registry was smaller than it is;
 * offering them would suggest the refusal is temporary.
 */
export function ExtensionsRoute() {
  const queryClient = useQueryClient();
  const [manifestUrl, setManifestUrl] = useState("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("all");
  const [installedMessage, setInstalledMessage] = useState("");
  const [updateReview, setUpdateReview] =
    useState<ExtensionUpdateReview | null>(null);
  const [reviewing, setReviewing] = useState<InstallPlan | null>(null);
  const [providerReview, setProviderReview] = useState<RemoteSourcePlan | null>(
    null,
  );
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState<ExtensionTab>("installed");
  const managed = useQuery({
    queryKey: ["managed-sources"],
    queryFn: bridge.sources.list,
  });

  const installed = useQuery({
    queryKey: ["extensions", "installed"],
    queryFn: () => bridge.extensions.installed(),
  });

  /*
    Installed and running are not the same thing. Stored code is re-verified
    against its fingerprint at startup, so an extension whose payload was
    altered on disk is present here and deliberately not loaded.
  */
  const running = useQuery({
    queryKey: ["extensions", "running"],
    queryFn: () => bridge.extensions.list(),
  });

  const registries = useQuery({
    queryKey: ["extensions", "registries"],
    queryFn: () => bridge.extensions.registries(),
  });

  const browse = useQuery({
    queryKey: ["extensions", "browse", registries.data],
    queryFn: () => bridge.extensions.browse(),
    enabled: registries.isSuccess,
  });
  const health = useQuery({
    queryKey: ["source-health"],
    queryFn: bridge.app.sourceHealth,
    staleTime: 15000,
  });
  const artworkById = new Map(
    browse.data?.entries.map(({ id, icon }) => [id, icon]),
  );

  const refresh = () => {
    for (const queryKey of [
      ["extensions"],
      ["source-health"],
      ["managed-sources"],
      ["manga"],
      ["anime-sources"],
      ["anime-discovery"],
      ["playback"],
      ["source-episodes"],
      ["anime-source-details"],
    ])
      void queryClient.invalidateQueries({ queryKey });
  };

  const setRegistries = useMutation({
    mutationFn: (urls: string[]) => bridge.extensions.setRegistries(urls),
    onSuccess: refresh,
  });

  const prepare = useMutation({
    mutationFn: (candidate: InstallCandidate | string) =>
      bridge.extensions.prepare(candidate),
    onSuccess: (review) => {
      setInstalledMessage("");
      setAdding(false);
      setManifestUrl("");
      install.reset();
      installProvider.reset();
      if (review.kind === "provider") {
        setReviewing(null);
        setProviderReview(review.plan);
      } else {
        setProviderReview(null);
        setReviewing(review.plan);
      }
    },
  });

  const installProvider = useMutation({
    mutationFn: ({ token, hosts }: { token: string; hosts: string[] }) =>
      bridge.sources.applyRemote(token, hosts),
    onSuccess: () => {
      setProviderReview(null);
      setInstalledMessage(
        "Source installed. You can now pick it when you watch or read.",
      );
      setTab("providers");
      refresh();
    },
  });
  const install = useMutation({
    mutationFn: (input: { candidate: InstallCandidate; granted: string[] }) =>
      bridge.extensions.install(input),
    onSuccess: () => {
      setReviewing(null);
      setInstalledMessage("Extension installed and ready to use.");
      setTab("installed");
      refresh();
    },
  });

  /*
    Loading from a folder goes through the same review screen as a registry
    install. The consent is the part that matters, and a second prompt for the
    local case would be free to drift from the first.
  */
  const pickUnpacked = useMutation({
    mutationFn: () => bridge.extensions.pickUnpacked(),
    onSuccess: (plan) => {
      if (plan) {
        setAdding(false);
        installUnpacked.reset();
        setProviderReview(null);
        setReviewing(plan);
      }
    },
  });

  const installUnpacked = useMutation({
    mutationFn: (input: { folder: string; granted: string[] }) =>
      bridge.extensions.installUnpacked(input),
    onSuccess: () => {
      setReviewing(null);
      setInstalledMessage("Extension installed and ready to use.");
      setTab("installed");
      refresh();
    },
  });

  const checkUpdates = useMutation({
    mutationFn: bridge.extensions.checkUpdates,
  });
  const prepareUpdate = useMutation({
    mutationFn: bridge.extensions.prepareUpdate,
    onSuccess: (review) => {
      applyUpdate.reset();
      if (review.changed) setUpdateReview(review);
      else setInstalledMessage("This extension is already up to date.");
    },
  });
  const applyUpdate = useMutation({
    mutationFn: (input: { token: string; granted: string[] }) =>
      bridge.extensions.applyUpdate(input.token, input.granted),
    onSettled: refresh,
    onSuccess: () => {
      setUpdateReview(null);
      setInstalledMessage("Extension updated.");
      checkUpdates.reset();
    },
  });

  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      bridge.extensions.setEnabled(id, enabled),
    onSettled: refresh,
  });

  const uninstall = useMutation({
    mutationFn: (id: string) => bridge.extensions.uninstall(id),
    onSuccess: refresh,
  });

  const installedIds = new Set([
    ...(installed.data ?? []).map((entry) => entry.id),
    ...(managed.data ?? []).map((entry) => entry.id),
  ]);
  const runningIds = new Set(running.data ?? []);
  const matches = (
    entry: CategorizedExtension & { name: string; id: string },
  ) =>
    `${entry.name} ${entry.id}`
      .toLowerCase()
      .includes(search.trim().toLowerCase()) &&
    matchesExtensionCategory(entry, kind);
  const listed: (CategorizedExtension & { name: string; id: string })[] =
    (tab === "installed" ? installed.data : browse.data?.entries) ?? [];
  const installedGroups = splitByKind((installed.data ?? []).filter(matches));
  const availableGroups = splitByKind(
    (browse.data?.entries ?? []).filter(matches),
  );
  const filtering = tab === "installed" || tab === "available";
  const updates = checkUpdates.data ?? [];
  const ready = updates.filter((row) => row.status === "available");
  const unchecked = updates.filter((row) => row.status === "error").length;
  const failure =
    checkUpdates.error ??
    prepareUpdate.error ??
    toggle.error ??
    uninstall.error;
  const busy =
    prepare.isPending ||
    installProvider.isPending ||
    install.isPending ||
    installUnpacked.isPending;
  // The filter pills belong to one list; a kind it lacks would show nothing.
  useEffect(() => setKind("all"), [tab]);

  return (
    <div className="cine-page cine-controls extensions-page">
      <header className="cine-heading extensions-heading">
        <h1>Extensions</h1>
        <div className="ui-actions">
          <button
            type="button"
            className="btn btn-ghost"
            disabled={checkUpdates.isPending || applyUpdate.isPending}
            onClick={() => {
              setInstalledMessage("");
              prepareUpdate.reset();
              checkUpdates.mutate();
            }}
          >
            <RefreshCw
              className={checkUpdates.isPending ? "animate-spin" : ""}
              aria-hidden="true"
            />
            {checkUpdates.isPending ? "Checking updates…" : "Check for updates"}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              prepare.reset();
              pickUnpacked.reset();
              setAdding(true);
            }}
          >
            <Plus aria-hidden="true" />
            Add extension
          </button>
        </div>
      </header>

      <div className="extensions-bar">
        <ExtensionTabs
          tab={tab}
          onChange={setTab}
          counts={{
            providers: managed.data?.length,
            installed: installed.data?.length,
            available: browse.data?.entries.length,
            registries: registries.data?.length,
          }}
        />
        {filtering && (
          <div className="ui-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              aria-label="Search extensions"
              placeholder="Search extensions"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSearch("");
              }}
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={(event) => {
                  setSearch("");
                  event.currentTarget.parentElement
                    ?.querySelector("input")
                    ?.focus();
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </div>

      <div className="extensions-body">
        {installedMessage && (
          <div role="status" className="cine-notice">
            {installedMessage}
          </div>
        )}
        {failure && (
          <p role="alert" className="cine-notice extensions-failed">
            {failure.message}
          </p>
        )}
        {checkUpdates.data && !checkUpdates.isPending && (
          <div role="status" className="cine-notice">
            {updates.length === 0
              ? "No extensions installed yet, so there is nothing to update."
              : ready.length
                ? `${plural(ready.length, "update")} ready: ${ready.map((row) => row.name).join(", ")}.`
                : unchecked === updates.length
                  ? "Vestra could not check for updates."
                  : unchecked
                    ? "Everything else is up to date."
                    : "Everything is up to date."}
            {unchecked > 0 && unchecked < updates.length && (
              <span className="cine-quiet">
                {plural(unchecked, "extension")} could not be checked.
              </span>
            )}
            {tab !== "providers" &&
              ready.some((row) => row.kind === "provider") && (
                <button
                  type="button"
                  className="cine-link"
                  onClick={() => setTab("providers")}
                >
                  Open Compatibility
                </button>
              )}
            {tab !== "installed" && ready.some((row) => row.kind === "sdk") && (
              <button
                type="button"
                className="cine-link"
                onClick={() => setTab("installed")}
              >
                Open Installed
              </button>
            )}
          </div>
        )}

        {filtering && listed.length > 0 && (
          <div
            className="cine-pills"
            role="group"
            aria-label="Extension category"
          >
            {[["all", "All"] as const, ...CATEGORIES]
              .filter(([id]) =>
                listed.some((entry) => matchesExtensionCategory(entry, id)),
              )
              .map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className="cine-pill-toggle"
                  aria-pressed={kind === id}
                  onClick={() => setKind(id)}
                >
                  {label}
                </button>
              ))}
          </div>
        )}

        <TabPanel id="providers" tab={tab}>
          <ProviderExtensions
            artwork={browse.data?.entries ?? []}
            updates={updates.filter((row) => row.kind === "provider")}
          />
        </TabPanel>

        <TabPanel id="installed" tab={tab}>
          {installed.isPending && <ExtensionRowsLoading />}
          {installed.error && (
            <p role="alert" className="cine-notice">
              Could not read your extensions.
              <button
                type="button"
                className="cine-link"
                onClick={() => void installed.refetch()}
              >
                Try again
              </button>
            </p>
          )}
          {installed.data?.length === 0 && (
            <div className="extension-empty">
              <h2>No extensions yet</h2>
              <p>
                Extensions give Vestra places to stream anime, films and shows,
                or to read manga. You review what each one may do before it is
                installed.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setTab("available")}
              >
                Browse extensions
              </button>
            </div>
          )}
          {!!installed.data?.length && installedGroups.length === 0 && (
            <NoMatches
              onReset={() => {
                setSearch("");
                setKind("all");
              }}
            />
          )}
          {installedGroups.map((group) => (
            <section
              key={group.label}
              aria-label={group.label}
              className="extension-group"
            >
              <h2>{group.label}</h2>
              <ul className="ui-panel extension-list">
                {group.items.map((entry) => {
                  const enabled = entry.enabled !== false;
                  const update = updates.find(
                    (row) => row.kind === "sdk" && row.id === entry.id,
                  );
                  const last = health.data?.find(
                    (row) => row.id === `ext-${entry.id}`,
                  )?.observation;
                  const problem = entry.driftDetectedAt
                    ? "Its published code has changed since you installed it. Check for updates to review it."
                    : enabled && running.data && !runningIds.has(entry.id)
                      ? "Turned on, but not running. Turn it off and on again."
                      : update?.status === "error"
                        ? `Could not check for updates. ${update.message}`
                        : enabled && last?.state === "failed"
                          ? `Last stream failed. ${
                              playbackIssue(
                                new PlaybackFailure(last.code ?? "unknown"),
                              ).message
                            }`
                          : undefined;
                  const permissions = entry.grant.granted.map(
                    (permission) =>
                      PERMISSION_DESCRIPTORS[permission]?.title ?? permission,
                  );
                  return (
                    <ExtensionRow
                      key={entry.id}
                      name={entry.name}
                      icon={entry.manifest.icon || artworkById.get(entry.id)}
                      version={entry.version}
                      description={extensionDescription(
                        entry.manifest.description,
                        entry.type,
                      )}
                      problem={problem}
                      enabled={enabled}
                      switching={
                        toggle.isPending && toggle.variables.id === entry.id
                      }
                      onSwitch={(next) =>
                        toggle.mutate({ id: entry.id, enabled: next })
                      }
                      update={
                        update?.status === "available" && (
                          <button
                            type="button"
                            className="btn"
                            disabled={
                              prepareUpdate.isPending || applyUpdate.isPending
                            }
                            onClick={() => prepareUpdate.mutate(entry.id)}
                          >
                            Update to {update.version}
                          </button>
                        )
                      }
                      menu={
                        <MoreMenu
                          label={`More options for ${entry.name}`}
                          className="cine-tool"
                        >
                          {entry.manifest.role === "plugin" &&
                            runningIds.has(entry.id) && (
                              <Link
                                to={`/plugins?plugin=${encodeURIComponent(entry.id)}`}
                                data-close
                              >
                                Open plugin
                              </Link>
                            )}
                          <button
                            type="button"
                            data-close
                            disabled={
                              prepareUpdate.isPending || applyUpdate.isPending
                            }
                            onClick={() => {
                              setInstalledMessage("");
                              prepareUpdate.mutate(entry.id);
                            }}
                          >
                            Check for updates
                          </button>
                          <button
                            type="button"
                            data-close
                            disabled={uninstall.isPending}
                            onClick={() => uninstall.mutate(entry.id)}
                          >
                            Uninstall
                          </button>
                        </MoreMenu>
                      }
                      details={
                        <>
                          {entry.manifest.author && (
                            <ExtensionFact label="Made by">
                              {entry.manifest.author}
                            </ExtensionFact>
                          )}
                          <ExtensionFact label="Allowed to">
                            {permissions.length
                              ? permissions.join(", ")
                              : "Nothing extra"}
                          </ExtensionFact>
                          {entry.grant.allowedHosts.length > 0 && (
                            <ExtensionFact label="Websites">
                              {entry.grant.allowedHosts.join(", ")}
                            </ExtensionFact>
                          )}
                          <ExtensionFact label="ID">{entry.id}</ExtensionFact>
                        </>
                      }
                    />
                  );
                })}
              </ul>
            </section>
          ))}
        </TabPanel>

        <TabPanel id="available" tab={tab}>
          {browse.error ? (
            <div role="alert" className="cine-notice">
              Could not load extensions. {(browse.error as Error).message}
              <button
                type="button"
                className="cine-link"
                onClick={() => void browse.refetch()}
              >
                Try again
              </button>
            </div>
          ) : browse.isFetching && !browse.data ? (
            <div role="status" className="extension-grid extension-loading">
              <span className="sr-only">Loading extensions…</span>
              {Array.from({ length: 8 }, (_, index) => (
                <i key={index} />
              ))}
            </div>
          ) : registries.data?.length === 0 && !browse.data?.entries.length ? (
            <div className="extension-empty">
              <h2>Nowhere to browse yet</h2>
              <p>
                A registry is a web address that lists extensions. Add one you
                trust, or add a single extension from its link.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setTab("registries")}
              >
                Add a registry
              </button>
            </div>
          ) : browse.data?.entries.length === 0 ? (
            <div className="extension-empty">
              <h2>Nothing listed</h2>
              <p>Your registries did not return any extensions.</p>
              <button
                type="button"
                className="btn"
                disabled={browse.isFetching}
                onClick={() => void browse.refetch()}
              >
                Try again
              </button>
            </div>
          ) : (
            browse.data &&
            availableGroups.length === 0 && (
              <NoMatches
                onReset={() => {
                  setSearch("");
                  setKind("all");
                }}
              />
            )
          )}
          {prepare.error && !adding && (
            <p role="alert" className="cine-notice extensions-failed">
              {prepare.error.message}
            </p>
          )}
          {availableGroups.map((group) => (
            <section
              key={group.label}
              aria-label={group.label}
              className="extension-group"
            >
              <h2>{group.label}</h2>
              <div className="extension-grid">
                {group.items.map((entry) => (
                  <ExtensionCard
                    key={`${entry.registryUrl}:${entry.id}`}
                    entry={entry}
                    installed={installedIds.has(entry.id)}
                    busy={busy}
                    opening={
                      prepare.isPending &&
                      typeof prepare.variables === "object" &&
                      prepare.variables.id === entry.id &&
                      prepare.variables.registryUrl === entry.registryUrl
                    }
                    onReview={() =>
                      prepare.mutate({
                        id: entry.id,
                        name: entry.name,
                        version: entry.version,
                        type: extensionTypeSchema.parse(entry.type),
                        manifestURI: entry.manifestURI,
                        payloadURI: entry.payloadURI,
                        registryUrl: entry.registryUrl,
                      })
                    }
                  />
                ))}
              </div>
            </section>
          ))}
          {browse.data && (
            <div className="extension-note">
              {browse.data.errors.map((problem) => (
                <p key={problem.registryUrl} className="ui-warning">
                  Could not load {problem.registryUrl}: {problem.message}
                </p>
              ))}
              {browse.data.rejected > 0 && (
                <p className="ui-hint">
                  {plural(browse.data.rejected, "listing")} skipped because
                  details were missing.
                </p>
              )}
              {browse.data.entries.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Refresh available extensions"
                  disabled={browse.isFetching}
                  onClick={() => void browse.refetch()}
                >
                  <RefreshCw
                    className={browse.isFetching ? "animate-spin" : ""}
                    aria-hidden="true"
                  />
                  Refresh list
                </button>
              )}
            </div>
          )}
        </TabPanel>

        <TabPanel id="registries" tab={tab}>
          <Registries
            urls={registries.data ?? []}
            busy={setRegistries.isPending}
            error={setRegistries.error as Error | null}
            onChange={(urls) => setRegistries.mutate(urls)}
          />
        </TabPanel>
      </div>

      {adding && (
        <Dialog
          title="Add an extension"
          subtitle="You can check what it asks for before it is installed."
          busy={prepare.isPending}
          onClose={() => setAdding(false)}
          onSubmit={() => prepare.mutate(manifestUrl.trim())}
          footer={
            <>
              {(prepare.error ?? pickUnpacked.error) && (
                <p role="alert" className="ui-error">
                  {(prepare.error ?? pickUnpacked.error)?.message}
                </p>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={prepare.isPending}
                onClick={() => setAdding(false)}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={busy || !manifestUrl.trim()}
              >
                {prepare.isPending ? "Checking…" : "Review installation"}
              </button>
            </>
          }
        >
          <div className="ui-form">
            <label>
              Link to its manifest
              <input
                type="url"
                required
                maxLength={4096}
                className="input"
                value={manifestUrl}
                onChange={(event) => setManifestUrl(event.target.value)}
                placeholder="https://example.org/manifest.json"
              />
            </label>
          </div>
          <div>
            <h3>Already on this computer?</h3>
            <div className="ui-actions">
              <button
                type="button"
                className="btn"
                disabled={busy || pickUnpacked.isPending}
                onClick={() => pickUnpacked.mutate()}
              >
                <FolderOpen aria-hidden="true" />
                {pickUnpacked.isPending
                  ? "Opening…"
                  : "Choose extension folder"}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setAdding(false);
                  setTab("providers");
                }}
              >
                Import a provider script
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {providerReview && (
        <RemoteSourceReview
          key={providerReview.token}
          plan={providerReview}
          busy={installProvider.isPending}
          error={installProvider.error?.message}
          onCancel={() => setProviderReview(null)}
          onApply={(hosts) =>
            installProvider.mutate({ token: providerReview.token, hosts })
          }
        />
      )}
      {updateReview && (
        <ReviewDialog
          key={updateReview.token}
          plan={updateReview.plan}
          heading="Update"
          currentVersion={updateReview.currentVersion}
          initialGranted={updateReview.retainedPermissions}
          busy={applyUpdate.isPending}
          error={applyUpdate.error}
          onCancel={() => setUpdateReview(null)}
          onInstall={(granted) =>
            applyUpdate.mutate({ token: updateReview.token, granted })
          }
        />
      )}
      {reviewing && (
        <ReviewDialog
          plan={reviewing}
          busy={install.isPending || installUnpacked.isPending}
          error={(install.error ?? installUnpacked.error) as Error | null}
          onCancel={() => setReviewing(null)}
          onInstall={(granted) => {
            // Local plans carry a folder path where a registry plan carries a
            // URL, and the two install paths are not interchangeable.
            if (reviewing.candidate.registryUrl === LOCAL_UNPACKED) {
              installUnpacked.mutate({
                folder: folderOf(reviewing.candidate.manifestURI),
                granted,
              });
              return;
            }

            install.mutate({ candidate: reviewing.candidate, granted });
          }}
        />
      )}
    </div>
  );
}

function NoMatches({ onReset }: { onReset: () => void }) {
  return (
    <div className="extension-empty" role="status">
      <h2>No matching extensions</h2>
      <p>Try another name or category.</p>
      <button type="button" className="btn" onClick={onReset}>
        Show all
      </button>
    </div>
  );
}

/** The four sections of the Extensions page, shown one at a time. */
type ExtensionTab = "providers" | "installed" | "available" | "registries";

const EXTENSION_TABS: { id: ExtensionTab; label: string }[] = [
  { id: "installed", label: "Installed" },
  { id: "available", label: "Browse" },
  { id: "registries", label: "Registries" },
  { id: "providers", label: "Compatibility" },
];

function TabPanel({
  id,
  tab,
  children,
}: {
  id: ExtensionTab;
  tab: ExtensionTab;
  children: React.ReactNode;
}) {
  return (
    <div
      role="tabpanel"
      id={`ext-panel-${id}`}
      aria-labelledby={`ext-tab-${id}`}
      hidden={tab !== id}
    >
      {children}
    </div>
  );
}

function ExtensionTabs({
  tab,
  counts,
  onChange,
}: {
  tab: ExtensionTab;
  counts: Record<ExtensionTab, number | undefined>;
  onChange: (tab: ExtensionTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Extension sections"
      className="extension-tabs"
    >
      {EXTENSION_TABS.map((entry, index) => {
        const active = entry.id === tab;
        const count = counts[entry.id];
        return (
          <button
            key={entry.id}
            id={`ext-tab-${entry.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`ext-panel-${entry.id}`}
            tabIndex={active ? 0 : -1}
            onKeyDown={(event) => {
              const count = EXTENSION_TABS.length;
              const next = {
                ArrowRight: (index + 1) % count,
                ArrowLeft: (index + count - 1) % count,
                Home: 0,
                End: count - 1,
              }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              const target = EXTENSION_TABS[next]!;
              onChange(target.id);
              document.getElementById(`ext-tab-${target.id}`)?.focus();
            }}
            onClick={() => onChange(entry.id)}
          >
            {entry.label}
            {!!count && <span>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** Registry URLs the user has chosen to browse. */
function Registries({
  urls,
  busy,
  error,
  onChange,
}: {
  urls: string[];
  busy: boolean;
  error: Error | null;
  onChange: (urls: string[]) => void;
}) {
  const [draft, setDraft] = useState("");
  return (
    <section className="ui-group" aria-label="Registries">
      <header className="ui-group-head">
        <div>
          <h2>Registries</h2>
          <p>
            Lists of extensions on the web. Everything they offer shows up in
            Browse, so only add ones you trust.
          </p>
        </div>
      </header>
      <div className="ui-panel" data-padded>
        {urls.length > 0 && (
          <ul className="extension-registries">
            {urls.map((url) => (
              <li key={url}>
                <span data-selectable title={url}>
                  {url}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-square"
                  aria-label={`Remove ${url}`}
                  title="Remove registry"
                  disabled={busy}
                  onClick={() =>
                    onChange(urls.filter((entry) => entry !== url))
                  }
                >
                  <Trash2 aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="extension-registry-form"
          onSubmit={(event) => {
            event.preventDefault();
            const value = draft.trim();
            if (value.length === 0) return;
            onChange([...new Set([...urls, value])]);
            setDraft("");
          }}
        >
          <input
            className="input"
            aria-label="Registry address"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="https://example.com/registry.json"
            spellCheck={false}
          />
          <button
            type="submit"
            className={urls.length ? "btn" : "btn btn-primary"}
            disabled={busy || draft.trim().length === 0}
          >
            Add registry
          </button>
        </form>
        <p className="ui-hint">
          It must start with https and be a public address.
        </p>
        {error && (
          <p role="alert" className="ui-error">
            {error.message}
          </p>
        )}
      </div>
    </section>
  );
}

/** A registry listing with one action, which opens the review step. */
function ExtensionCard({
  entry,
  installed,
  busy,
  opening,
  onReview,
}: {
  entry: BrowseEntry;
  installed: boolean;
  busy: boolean;
  opening: boolean;
  onReview: () => void;
}) {
  const support = extensionSupport(entry);
  const health = healthOf(entry);
  const installable =
    support.supported &&
    entry.manifestURI.length > 0 &&
    !entry.tags.includes("installation-blocked");
  const caution = !support.supported
    ? support.reason
    : !installable
      ? "This listing has no install link. Ask its author to add one."
      : health === "broken"
        ? "Reported broken"
        : entry.tags.includes("experimental")
          ? "Experimental. Its website is not reachable right now."
          : health === "deprecated"
            ? "No longer maintained"
            : null;
  return (
    <article className="extension-card">
      <ExtensionArtwork name={entry.name} icon={entry.icon} />
      <div className="ui-copy">
        <h3 title={entry.name}>{entry.name}</h3>
        <p className="ui-hint">
          {entry.author ? `By ${entry.author}, ` : "Version "}
          {entry.version}
        </p>
      </div>
      <p className="extension-summary">
        {extensionDescription(entry.description, entry.type)}
      </p>
      <footer>
        {caution && <p className="ui-warning">{caution}</p>}
        {installed ? (
          <span className="extension-installed">Installed</span>
        ) : (
          installable && (
            <button
              type="button"
              className="btn"
              aria-label={`Install ${entry.name}`}
              disabled={busy}
              onClick={onReview}
            >
              {opening ? "Checking…" : "Install"}
            </button>
          )
        )}
      </footer>
    </article>
  );
}

/**
 * The consent step.
 *
 * New installations start unchecked. Updates retain previously granted
 * permissions; newly requested permissions still need explicit consent.
 */
function ReviewDialog({
  plan,
  heading = "Install",
  currentVersion,
  initialGranted = [],
  busy,
  error,
  onCancel,
  onInstall,
}: {
  plan: InstallPlan;
  heading?: "Install" | "Update";
  currentVersion?: string;
  initialGranted?: string[];
  busy: boolean;
  error: Error | null;
  onCancel: () => void;
  onInstall: (granted: string[]) => void;
}) {
  const [granted, setGranted] = useState<string[]>(initialGranted);
  const toggle = (permission: string) =>
    setGranted((current) =>
      current.includes(permission)
        ? current.filter((entry) => entry !== permission)
        : [...current, permission],
    );
  const { manifest } = plan;
  return (
    <Dialog
      title={`${heading} ${manifest.name}`}
      art={<ExtensionArtwork name={manifest.name} icon={manifest.icon} />}
      subtitle={
        currentVersion
          ? `Version ${currentVersion} to ${manifest.version}`
          : `Version ${manifest.version}${manifest.author ? `, by ${manifest.author}` : ""}`
      }
      busy={busy}
      onClose={onCancel}
      footer={
        <>
          {error && (
            <p role="alert" className="ui-error">
              {error.message}
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onCancel}
            disabled={busy}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => onInstall(granted)}
          >
            {busy
              ? heading === "Update"
                ? "Updating…"
                : "Installing…"
              : granted.length === 0 && plan.requested.length > 0
                ? `${heading} with no permissions`
                : heading}
          </button>
        </>
      }
    >
      <section>
        <h3>
          {plan.requested.length ? "Choose what it may do" : "Permissions"}
        </h3>
        {plan.requested.length === 0 ? (
          <p className="ui-hint">
            It asks for nothing. It cannot reach the internet or read your
            library.
          </p>
        ) : (
          <div className="extension-permissions">
            {plan.requested.map((permission) => {
              const descriptor = PERMISSION_DESCRIPTORS[permission];
              return (
                <label key={permission}>
                  <input
                    type="checkbox"
                    checked={granted.includes(permission)}
                    onChange={() => toggle(permission)}
                  />
                  <span className="ui-copy">
                    <span className="ui-label">{descriptor.title}</span>
                    <span className="ui-hint">{descriptor.risk}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
        {manifest.catalogueSource === "tmdb" && (
          <p className="ui-hint">
            It uses Vestra's TMDb connection for search and episode details.
            Your TMDb key stays in Vestra.
          </p>
        )}
      </section>
      {plan.hosts.length > 0 && (
        <section>
          <h3>Websites it can reach</h3>
          <p className="ui-hint" data-selectable>
            {plan.hosts.join(", ")}
          </p>
        </section>
      )}
      {plan.warnings.length > 0 && (
        <section>
          <h3>Worth knowing</h3>
          <ul className="extension-warnings">
            {plan.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="extension-pin" data-pinned={plan.pinned || undefined}>
        {plan.pinned ? (
          <ShieldCheck size={18} aria-hidden="true" />
        ) : (
          <TriangleAlert size={18} aria-hidden="true" />
        )}
        {plan.pinned
          ? "Its code is locked to one version, so it cannot change on you."
          : "Its author can change the code behind this link at any time."}
      </p>
      <details className="ui-more">
        <summary>Where this comes from</summary>
        <dl className="extension-facts">
          <ExtensionFact label="ID">{manifest.id}</ExtensionFact>
          <ExtensionFact label="Registry">
            {plan.candidate.registryUrl === LOCAL_UNPACKED
              ? "A folder on this computer"
              : plan.candidate.registryUrl}
          </ExtensionFact>
          <ExtensionFact label="Manifest">
            {plan.candidate.manifestURI}
          </ExtensionFact>
        </dl>
      </details>
    </Dialog>
  );
}
