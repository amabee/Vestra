import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Settings, SettingsPatch } from "@vestra/types";
import { bridge } from "@/lib/bridge";
import { SettingsBlock } from "./controls";
const accountKey = ["anilist-account"];
const date = (value: number | null | undefined) =>
  value
    ? new Date(value).toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "Never";
export function AniListConnection({
  settings,
  update,
}: {
  settings: Settings;
  update: (patch: SettingsPatch) => void;
}) {
  const cache = useQueryClient();
  useEffect(
    () =>
      bridge.anilistAccount.onChanged((value) =>
        cache.setQueryData(accountKey, value),
      ),
    [cache],
  );
  const status = useQuery({
    queryKey: accountKey,
    queryFn: bridge.anilistAccount.status,
    refetchInterval: (query) =>
      query.state.data?.backingUp ||
      ["waiting", "connecting"].includes(query.state.data?.login?.phase ?? "")
        ? 2000
        : 30000,
    staleTime: 0,
    retry: false,
  });
  const [notice, setNotice] = useState("");
  const action = useMutation({
    mutationFn: async (value: {
      kind:
        | "sign-in"
        | "cancel-sign-in"
        | "disconnect"
        | "backup"
        | "export"
        | "sync";
    }) => {
      setNotice("");
      if (value.kind === "sync") return bridge.anilistAccount.sync();
      if (value.kind === "sign-in") return bridge.anilistAccount.signIn();
      if (value.kind === "cancel-sign-in")
        return bridge.anilistAccount.cancelSignIn();
      if (value.kind === "disconnect")
        return bridge.anilistAccount.disconnect();
      if (value.kind === "backup") return bridge.anilistAccount.backup();
      if (value.kind === "export") {
        const saved = await bridge.anilistAccount.exportLatest();
        setNotice(
          saved
            ? "Backup exported. This file includes private list data, but no credentials."
            : "Export canceled.",
        );
        return;
      }
    },
    onSuccess: (value) => {
      if (value) cache.setQueryData(accountKey, value);
    },
    onSettled: () => cache.invalidateQueries({ queryKey: accountKey }),
  });
  const value = status.data;
  const signingIn =
    value?.login?.phase === "waiting" || value?.login?.phase === "connecting";
  const retryBlocked = (at?: number | null) => (at ?? 0) > Date.now();
  return (
    <SettingsBlock
      title="AniList account"
      keywords="local account connect disconnect sign in sync backup status automatic lists"
      note={
        value?.connected
          ? "Your anime and manga lists sync with AniList."
          : "Sign in to sync your anime and manga lists and keep encrypted backups."
      }
    >
      <div className="settings-account">
        {value?.user?.avatar ? (
          <img src={value.user.avatar} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="settings-avatar" aria-hidden="true">
            {value?.user?.name?.[0]?.toUpperCase() ?? <UserRound />}
          </span>
        )}
        <div className="settings-copy">
          <p role="status" className="settings-label">
            {status.isPending
              ? "Checking account…"
              : value?.connected
                ? `Connected as ${value.user?.name}`
                : value?.needsReconnect
                  ? "AniList needs you to sign in again"
                  : value?.loadError
                    ? "Your saved account could not be opened"
                    : "Not connected"}
          </p>
          <p className="settings-hint">
            {signingIn ? (
              "Approve access in your browser. Vestra connects by itself."
            ) : value?.user ? (
              <a href={value.user.url} target="_blank" rel="noreferrer">
                View profile on AniList
              </a>
            ) : value?.loadError ? (
              "Reconnect, or disconnect to reset it."
            ) : (
              "Opens AniList in your browser."
            )}
          </p>
        </div>
        <div className="settings-actions">
          {!value?.connected && (
            <button
              className="btn btn-primary"
              disabled={
                status.isPending ||
                action.isPending ||
                !value?.encryptionAvailable ||
                value?.login?.configured === false ||
                signingIn
              }
              onClick={() => action.mutate({ kind: "sign-in" })}
            >
              {value?.login?.phase === "connecting"
                ? "Finishing sign-in…"
                : signingIn
                  ? "Waiting for AniList…"
                  : value?.needsReconnect
                    ? "Reconnect with AniList"
                    : "Sign in with AniList"}
            </button>
          )}
          {!value?.connected && signingIn && (
            <button
              className="btn btn-ghost"
              disabled={action.isPending}
              onClick={() => action.mutate({ kind: "cancel-sign-in" })}
            >
              Cancel sign-in
            </button>
          )}
          {(value?.connected || value?.needsReconnect || value?.loadError) && (
            <button
              className="btn btn-ghost"
              disabled={action.isPending}
              onClick={() => action.mutate({ kind: "disconnect" })}
            >
              Disconnect AniList
            </button>
          )}
        </div>
      </div>
      {value?.login?.message && (
        <p role="alert" className="settings-warning">
          {value.login.message}
        </p>
      )}
      {value?.login?.configured === false && (
        <p role="alert" className="settings-warning">
          AniList sign-in is unavailable in this build. Please update Vestra.
        </p>
      )}
      {value && !value.encryptionAvailable && (
        <p role="alert" className="settings-error">
          Secure storage is unavailable. Account connection and backups are
          disabled.
        </p>
      )}
      {(value?.connected || value?.user) && (
        <div className="settings-split">
          <div className="settings-copy">
            <h4 className="settings-label">List sync</h4>
            <p role="status" className="settings-hint">
              Last sync: {date(value.sync?.lastSyncAt)},{" "}
              {value.sync?.pending ?? 0} pending
            </p>
            {value.sync?.retryAt && (
              <p className="settings-hint">
                Next retry: {date(value.sync.retryAt)}
              </p>
            )}
          </div>
          <button
            className="btn"
            disabled={
              action.isPending ||
              !value.connected ||
              value.sync?.syncing ||
              retryBlocked(value.sync?.retryAt)
            }
            onClick={() => action.mutate({ kind: "sync" })}
          >
            {value.sync?.syncing ? "Syncing…" : "Sync AniList now"}
          </button>
          {!!value.sync?.unmatched && (
            <p className="settings-warning">
              {value.sync.unmatched} titles need an exact AniList match. Open
              the matching catalogue title to link the reading source.
            </p>
          )}
          {value.sync?.lastError && (
            <p role="alert" className="settings-warning">
              {value.sync.lastError}
            </p>
          )}
          <details className="settings-more">
            <summary>What syncs</summary>
            <p>
              Titles you save, and episodes or numbered chapters you finish, are
              sent to AniList. Titles added to a playlist are saved there as
              planned, while playlist names and order stay in Vestra. Lists you
              already have on AniList appear here automatically.
            </p>
          </details>
        </div>
      )}
      {(value?.connected || value?.user) && (
        <div className="settings-split">
          <div className="settings-copy">
            <h4 className="settings-label">List backups</h4>
            <p className="settings-hint">
              Last backup: {date(value?.lastBackupAt)},{" "}
              {value?.backupCount ?? 0} saved
            </p>
            {value?.nextBackupAttemptAt && (
              <p className="settings-hint">
                Next retry: {date(value.nextBackupAttemptAt)}
              </p>
            )}
          </div>
          <div className="settings-actions">
            <button
              className="btn btn-ghost"
              disabled={action.isPending || !value?.backupCount}
              onClick={() => action.mutate({ kind: "export" })}
            >
              Export latest
            </button>
            <button
              className="btn"
              disabled={
                action.isPending ||
                !value?.connected ||
                value?.backingUp ||
                retryBlocked(value?.nextBackupAttemptAt)
              }
              onClick={() => action.mutate({ kind: "backup" })}
            >
              {value?.backingUp ||
              (action.isPending && action.variables?.kind === "backup")
                ? "Backing up…"
                : "Back up now"}
            </button>
          </div>
          <label className="settings-nested">
            <span className="settings-copy">
              <span className="settings-label">Back up automatically</span>
              <span className="settings-hint">
                Once a day while Vestra is open. The seven latest encrypted
                copies are kept, even if you disconnect.
              </span>
            </span>
            <input
              aria-label="Automatically back up AniList lists"
              type="checkbox"
              role="switch"
              className="settings-switch"
              checked={settings.sources.anilistAutoBackup}
              onChange={(e) =>
                update({ sources: { anilistAutoBackup: e.target.checked } })
              }
            />
          </label>
        </div>
      )}
      {value?.lastBackupError && (
        <p role="alert" className="settings-warning">
          {value.lastBackupError}
        </p>
      )}
      {(action.error || status.error) && (
        <p role="alert" className="settings-error">
          {(action.error || status.error)?.message}
        </p>
      )}
      <p role="status" className="settings-hint">
        {notice}
      </p>
    </SettingsBlock>
  );
}
