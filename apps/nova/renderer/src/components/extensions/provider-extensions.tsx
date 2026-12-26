import { FileCode } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { MoreMenu } from "@/components/ui/more-menu";
import type { ExtensionUpdateSummary } from "../../../../shared/extension-updates";
import {
  ExtensionFact,
  ExtensionRow,
  ExtensionRowsLoading,
} from "./extension-row";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import { RemoteSourceReview } from "@/components/sources/remote-source";
import type {
  PickedSource,
  SourceOptions,
  SourceSummary,
  RemoteSourcePlan,
} from "../../../../shared/sources";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
export function ProviderExtensions({
  artwork = [],
  updates = [],
}: {
  artwork?: { id: string; icon?: string }[];
  updates?: ExtensionUpdateSummary[];
}) {
  const cache = useQueryClient();
  const sources = useQuery({
    queryKey: ["managed-sources"],
    queryFn: bridge.sources.list,
  });
  const [picked, setPicked] = useState<PickedSource | null>(null);
  const [editing, setEditing] = useState<SourceSummary | null>(null);
  const [replacing, setReplacing] = useState<SourceSummary | null>(null);
  const [remote, setRemote] = useState<RemoteSourcePlan | null>(null);
  const reviewRemote = (plan: RemoteSourcePlan) => {
    setRemote(plan);
    setPicked(null);
    setEditing(null);
    setReplacing(null);
  };
  const refresh = async () => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: ["managed-sources"] }),
      cache.invalidateQueries({ queryKey: ["manga"] }),
      cache.invalidateQueries({ queryKey: ["anime-sources"] }),
      cache.invalidateQueries({ queryKey: ["anime-discovery"] }),
      cache.invalidateQueries({ queryKey: ["playback"] }),
      cache.invalidateQueries({ queryKey: ["anime-source-details"] }),
      cache.invalidateQueries({ queryKey: ["source-episodes"] }),
    ]);
  };
  const action = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: refresh,
  });
  const pick = useMutation({
    mutationFn: async (target: SourceSummary | null) => ({
      file: await bridge.sources.pick(),
      target,
    }),
    onSuccess: ({ file, target }) => {
      if (!file) return;
      setPicked(file);
      setRemote(null);
      setReplacing(target);
      setEditing(null);
      action.reset();
    },
  });
  const sourceGroups = [
    { type: "onlinestream-provider", label: "Anime" },
    { type: "manga-provider", label: "Manga" },
  ].flatMap((group) => {
    const items = (sources.data ?? []).filter(
      (source) => source.type === group.type,
    );
    return items.length ? [{ ...group, items }] : [];
  });
  const failure = pick.error || action.error;
  const reviewing = !!(remote || picked || editing);
  return (
    <section aria-label="Compatibility imports" className="ui-group">
      <header className="ui-group-head">
        <div>
          <h2>Provider scripts</h2>
          <p>
            Anime and manga sources made for other apps, as JavaScript or
            TypeScript files.
          </p>
        </div>
        <button
          type="button"
          className="btn"
          disabled={pick.isPending || action.isPending}
          onClick={() => pick.mutate(null)}
        >
          <FileCode aria-hidden="true" />
          Import script
        </button>
      </header>
      {sources.isPending && <ExtensionRowsLoading />}
      {sources.error && (
        <p role="alert" className="cine-notice">
          {message(sources.error)}
        </p>
      )}
      {failure && !reviewing && (
        <p role="alert" className="cine-notice">
          {message(failure)}
        </p>
      )}
      {remote && (
        <RemoteSourceReview
          key={remote.token}
          plan={remote}
          busy={action.isPending}
          error={action.error ? message(action.error) : undefined}
          onCancel={() => setRemote(null)}
          onApply={(hosts) =>
            action.mutate(async () => {
              await bridge.sources.applyRemote(remote.token, hosts);
              setRemote(null);
            })
          }
        />
      )}
      {picked && replacing && (
        <Dialog
          title={`Replace the ${replacing.name} script?`}
          subtitle={`With ${picked.filename}, ${Math.ceil(picked.bytes / 1024)} KB`}
          busy={action.isPending}
          onClose={() => {
            setPicked(null);
            setReplacing(null);
          }}
          footer={
            <>
              {action.error && (
                <p role="alert" className="ui-error">
                  {message(action.error)}
                </p>
              )}
              <button
                type="button"
                className="btn btn-ghost"
                disabled={action.isPending}
                onClick={() => {
                  setPicked(null);
                  setReplacing(null);
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={action.isPending || pick.isPending}
                onClick={() =>
                  action.mutate(async () => {
                    await bridge.sources.replace(
                      replacing.id,
                      picked.token,
                      replacing.sourceHash,
                    );
                    setPicked(null);
                    setReplacing(null);
                  })
                }
              >
                {action.isPending ? "Replacing…" : "Replace script"}
              </button>
            </>
          }
        >
          <p className="ui-hint">
            Its settings and your progress are kept.{" "}
            {replacing.enabled
              ? "The new script is tested first. If it fails, Vestra goes back to the current one."
              : "It stays turned off, and is tested when you turn it on."}
          </p>
          <details className="ui-more">
            <summary>Script fingerprints</summary>
            <dl className="extension-facts">
              <ExtensionFact label="Current">
                {replacing.sourceHash}
              </ExtensionFact>
              <ExtensionFact label="New">{picked.sha256}</ExtensionFact>
            </dl>
          </details>
        </Dialog>
      )}
      {(picked || editing) && !replacing && (
        <SourceForm
          key={picked?.token ?? editing!.id}
          picked={picked}
          existing={editing}
          busy={action.isPending}
          failure={action.error ? message(action.error) : undefined}
          onCancel={() => {
            setPicked(null);
            setEditing(null);
            setReplacing(null);
          }}
          onSave={(options) =>
            action.mutate(async () => {
              if (picked) await bridge.sources.install(picked.token, options);
              else if (editing)
                await bridge.sources.update(editing.id, {
                  ...options,
                  enabled: editing.enabled,
                });
              setPicked(null);
              setEditing(null);
            })
          }
        />
      )}
      {sources.data?.length === 0 && (
        <div className="extension-empty">
          <h3>No provider scripts</h3>
          <p>
            You only need this if you already have a script for another app.
            Otherwise, look in Browse.
          </p>
        </div>
      )}
      {sourceGroups.map((group) => (
        <section
          key={group.type}
          aria-label={group.label}
          className="extension-group"
        >
          <h3>{group.label}</h3>
          <ul className="ui-panel extension-list">
            {group.items.map((source) => {
              const update = updates.find((row) => row.id === source.id);
              const review = () =>
                action.mutate(async () =>
                  reviewRemote(await bridge.sources.checkUpdates(source.id)),
                );
              return (
                <ExtensionRow
                  key={source.id}
                  name={source.name}
                  icon={artwork.find((entry) => entry.id === source.id)?.icon}
                  version={source.remote?.version}
                  description={
                    source.hosts.length
                      ? `Uses ${source.hosts.join(", ")}`
                      : "No websites allowed yet"
                  }
                  problem={
                    source.status === "error"
                      ? (source.error ?? "Needs attention")
                      : update?.status === "error"
                        ? `Could not check for updates. ${update.message}`
                        : undefined
                  }
                  enabled={source.enabled}
                  switching={action.isPending}
                  onSwitch={(enabled) =>
                    action.mutate(() =>
                      bridge.sources.update(source.id, { ...source, enabled }),
                    )
                  }
                  update={
                    update?.status === "available" && (
                      <button
                        type="button"
                        className="btn"
                        disabled={action.isPending}
                        onClick={review}
                      >
                        Update to {update.version}
                      </button>
                    )
                  }
                  menu={
                    <MoreMenu
                      label={`More options for ${source.name}`}
                      className="cine-tool"
                    >
                      {source.type === "onlinestream-provider" &&
                        source.status === "ready" && (
                          <Link
                            to={`/anime?source=${encodeURIComponent(`ext-csharp-${source.id}`)}`}
                            data-close
                          >
                            Browse its anime
                          </Link>
                        )}
                      <button
                        type="button"
                        data-close
                        disabled={action.isPending}
                        onClick={() => {
                          setEditing(source);
                          setRemote(null);
                          setPicked(null);
                          setReplacing(null);
                          action.reset();
                        }}
                      >
                        Configure
                      </button>
                      <button
                        type="button"
                        data-close
                        disabled={action.isPending || !source.enabled}
                        onClick={() =>
                          action.mutate(() => bridge.sources.check(source.id))
                        }
                      >
                        Test the script
                      </button>
                      <button
                        type="button"
                        data-close
                        disabled={action.isPending || pick.isPending}
                        onClick={() => pick.mutate(source)}
                      >
                        Replace script
                      </button>
                      {source.remote && (
                        <button
                          type="button"
                          data-close
                          disabled={action.isPending}
                          onClick={review}
                        >
                          Check for updates
                        </button>
                      )}
                      <button
                        type="button"
                        data-close
                        disabled={action.isPending}
                        onClick={() =>
                          action.mutate(() => bridge.sources.remove(source.id))
                        }
                      >
                        Remove
                      </button>
                    </MoreMenu>
                  }
                  details={
                    <>
                      <ExtensionFact label="ID">{source.id}</ExtensionFact>
                      <ExtensionFact label="Allowed websites">
                        {source.hosts.join(", ") || "None"}
                      </ExtensionFact>
                      {source.preferredServer && (
                        <ExtensionFact label="Server">
                          {source.preferredServer}
                        </ExtensionFact>
                      )}
                      {source.checkedAt && (
                        <ExtensionFact label="Last tested">
                          {new Date(source.checkedAt).toLocaleString([], {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </ExtensionFact>
                      )}
                      {source.versions.map((version) => (
                        <ExtensionFact
                          key={version.id}
                          label={`Earlier script, ${version.version}`}
                        >
                          {version.sourceHash.slice(0, 12)}{" "}
                          <button
                            type="button"
                            className="ui-link"
                            disabled={action.isPending}
                            onClick={() =>
                              action.mutate(() =>
                                bridge.sources.rollback(
                                  source.id,
                                  version.id,
                                  source.sourceHash,
                                ),
                              )
                            }
                          >
                            Restore
                          </button>
                        </ExtensionFact>
                      ))}
                    </>
                  }
                />
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}

function SourceForm({
  picked,
  existing,
  busy,
  failure,
  onCancel,
  onSave,
}: {
  picked: PickedSource | null;
  existing: SourceSummary | null;
  busy: boolean;
  failure?: string;
  onCancel: () => void;
  onSave: (options: SourceOptions) => void;
}) {
  const base = picked?.filename.replace(/\.(js|ts)$/i, "") || "";
  const [id, setId] = useState(
    existing?.id ?? base.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 100),
  );
  const [name, setName] = useState(existing?.name ?? base);
  const [type, setType] = useState<SourceOptions["type"]>(
    existing?.type ?? "onlinestream-provider",
  );
  const [hosts, setHosts] = useState(existing?.hosts.join("\n") ?? "");
  const [preferences, setPreferences] = useState(
    JSON.stringify(existing?.preferences ?? {}, null, 2),
  );
  const [compatibility, setCompatibility] = useState(
    existing?.compatibility ?? "",
  );
  const [server, setServer] = useState(existing?.preferredServer ?? "");
  const [error, setError] = useState("");
  const submit = () => {
    try {
      const parsed: unknown = JSON.parse(preferences);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        throw new Error("Preferences must be a JSON object.");
      setError("");
      onSave({
        id,
        name,
        type,
        hosts: [...new Set(hosts.split(/[\s,]+/).filter(Boolean))],
        preferences: parsed as Record<string, unknown>,
        compatibility:
          type === "onlinestream-provider" && compatibility
            ? "animesaturn-nested-player-v1"
            : undefined,
        preferredServer:
          type === "onlinestream-provider"
            ? server.trim() || undefined
            : undefined,
      });
    } catch (e) {
      setError(message(e));
    }
  };
  return (
    <Dialog
      title={
        picked ? `Import ${picked.filename}` : `Configure ${existing?.name}`
      }
      busy={busy}
      onClose={onCancel}
      onSubmit={submit}
      footer={
        <>
          {(error || failure) && (
            <p role="alert" className="ui-error">
              {error || failure}
            </p>
          )}
          <button
            className="btn btn-ghost"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : picked ? "Import source" : "Save settings"}
          </button>
        </>
      }
    >
      <div className="ui-form">
        <div className="ui-pair">
          <label>
            Name
            <input
              className="input"
              required
              maxLength={200}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Source ID
            <input
              className="input"
              required
              pattern="[a-zA-Z0-9._-]+"
              title="Letters, numbers, dots, dashes and underscores"
              maxLength={100}
              value={id}
              disabled={!!existing}
              onChange={(e) => setId(e.target.value)}
            />
          </label>
        </div>
        <label>
          Content
          <select
            className="select"
            value={type}
            onChange={(e) => setType(e.target.value as SourceOptions["type"])}
          >
            <option value="onlinestream-provider">Anime</option>
            <option value="manga-provider">Manga</option>
          </select>
        </label>
        <label>
          Allowed websites
          <textarea
            className="textarea"
            rows={3}
            placeholder={"example.org\ncdn.example.org"}
            value={hosts}
            onChange={(e) => setHosts(e.target.value)}
          />
          <span className="ui-hint">
            One per line. It can only reach the websites listed here.
          </span>
        </label>
        <details className="ui-more">
          <summary>Advanced</summary>
          <div className="ui-form">
            <label>
              Preferences (JSON)
              <textarea
                className="textarea"
                rows={5}
                maxLength={65536}
                value={preferences}
                onChange={(e) => setPreferences(e.target.value)}
              />
            </label>
            {type === "onlinestream-provider" && (
              <>
                <label>
                  Preferred server
                  <input
                    className="input"
                    list="source-servers"
                    placeholder="Chosen by the script"
                    maxLength={120}
                    value={server}
                    onChange={(e) => setServer(e.target.value)}
                  />
                  <datalist id="source-servers">
                    {existing?.servers?.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Compatibility
                  <select
                    className="select"
                    value={compatibility}
                    onChange={(e) =>
                      setCompatibility(e.target.value as typeof compatibility)
                    }
                  >
                    <option value="">Default</option>
                    <option value="animesaturn-nested-player-v1">
                      AnimeSaturn nested player
                    </option>
                  </select>
                </label>
              </>
            )}
          </div>
        </details>
      </div>
    </Dialog>
  );
}
