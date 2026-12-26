import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { bridge } from "@/lib/bridge";
import { SettingsBlock } from "./controls";
export function TorrentConnection() {
  const client = useQueryClient();
  const config = useQuery({
    queryKey: ["torrent-configuration"],
    queryFn: bridge.torrents.configuration,
  });
  const [draft, setDraft] = useState<{
    url: string;
    username: string;
    password: string;
  } | null>(null);
  const value = draft ?? {
    url: config.data?.url ?? "http://localhost:8080",
    username: config.data?.username ?? "",
    password: "",
  };
  const save = useMutation({
    mutationFn: bridge.torrents.save,
    onSuccess: async () => {
      setDraft(null);
      test.reset();
      await client.invalidateQueries({ queryKey: ["torrent-configuration"] });
      await client.invalidateQueries({ queryKey: ["torrents"] });
    },
  });
  const test = useMutation({ mutationFn: bridge.torrents.test });
  return (
    <SettingsBlock
      title="qBittorrent connection"
      keywords="torrents downloads client web ui address username password"
      note="Turn on the Web User Interface in qBittorrent, then enter its address here."
      actions={
        <Link to="/downloads" className="btn btn-ghost">
          Open downloads
        </Link>
      }
    >
      <form
        className="settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(value);
        }}
      >
        <fieldset
          disabled={save.isPending || config.isPending}
          className="settings-pair"
        >
          <label data-wide>
            Web UI address
            <input
              type="url"
              required
              className="input"
              value={value.url}
              onChange={(e) => setDraft({ ...value, url: e.target.value })}
            />
          </label>
          <label>
            Username
            <input
              required
              autoComplete="off"
              className="input"
              value={value.username}
              onChange={(e) => setDraft({ ...value, username: e.target.value })}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete="new-password"
              className="input"
              value={value.password}
              onChange={(e) => setDraft({ ...value, password: e.target.value })}
              placeholder={
                config.data?.saved
                  ? "Re-enter to replace the saved connection"
                  : "Web UI password"
              }
            />
          </label>
        </fieldset>
        <p className="settings-hint">
          Saved credentials are encrypted on this computer. Passwords are never
          returned to the interface.
        </p>
        <div className="settings-actions">
          <button
            className="btn btn-primary"
            disabled={
              save.isPending ||
              config.isPending ||
              !config.data?.encryptionAvailable ||
              (config.data?.saved && draft === null)
            }
          >
            {save.isPending ? "Saving…" : "Save connection"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={
              !config.data?.configured ||
              test.isPending ||
              save.isPending ||
              draft !== null
            }
            onClick={() => test.mutate()}
          >
            {test.isPending ? "Testing…" : "Test connection"}
          </button>
          {config.data?.saved && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
            >
              Remove saved connection
            </button>
          )}
        </div>
      </form>
      {config.isPending && (
        <p role="status" className="settings-hint">
          Reading connection…
        </p>
      )}
      {config.data && !config.data.encryptionAvailable && (
        <p role="alert" className="settings-warning">
          Secure storage is unavailable. Environment configuration can still be
          used.
        </p>
      )}
      {(config.error || config.data?.loadError) && (
        <p role="alert" className="settings-warning">
          Could not read the saved connection. Enter it again.
        </p>
      )}
      {save.error && (
        <p role="alert" className="settings-error">
          Could not save the connection. Check the address and secure storage.
        </p>
      )}
      {save.isSuccess && (
        <p role="status" className="settings-success">
          Connection settings saved.
        </p>
      )}
      {test.data && (
        <p
          role={test.data.connected ? "status" : "alert"}
          className="settings-hint"
        >
          {test.data.connected
            ? `Connected to qBittorrent ${test.data.version}.`
            : (test.data.error ??
              "Could not connect. Check the Web UI and credentials.")}
        </p>
      )}
      {test.error && (
        <p role="alert" className="settings-hint">
          Could not test the connection. Try again.
        </p>
      )}
    </SettingsBlock>
  );
}

export function LstConnection() {
  return (
    <TrackerConnection
      name="LST"
      statusQuery={bridge.torrents.lstStatus}
      saveKey={bridge.torrents.saveLst}
    />
  );
}

export function TorrentClawConnection() {
  return (
    <TrackerConnection
      name="TorrentClaw"
      statusQuery={bridge.torrents.torrentClawStatus}
      saveKey={bridge.torrents.saveTorrentClaw}
      keyGuide="https://torrentclaw.com/help/developers/api-key"
    />
  );
}

function TrackerConnection({
  name,
  statusQuery,
  saveKey,
  keyGuide,
}: {
  name: string;
  statusQuery: typeof bridge.torrents.lstStatus;
  saveKey: typeof bridge.torrents.saveLst;
  keyGuide?: string;
}) {
  const client = useQueryClient();
  const [token, setToken] = useState("");
  const status = useQuery({
    queryKey: ["tracker-connection", name],
    queryFn: statusQuery,
    retry: false,
  });
  const save = useMutation({
    mutationFn: ({ remove }: { remove: boolean }) =>
      saveKey(remove ? null : token),
    onSuccess: async () => {
      setToken("");
      await Promise.all([
        client.invalidateQueries({ queryKey: ["tracker-connection", name] }),
        client.invalidateQueries({ queryKey: ["torrent-search-plugins"] }),
      ]);
    },
  });
  return (
    <SettingsBlock
      title={`${name} connection`}
      keywords="torrents search api key"
      note={`Search ${name} from Downloads with your own API key. It is encrypted on this computer.`}
      actions={
        keyGuide && (
          <>
            <Link to="/extensions" className="btn btn-ghost">
              Find in Extensions
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => void bridge.shell.openExternal(keyGuide)}
            >
              Get a free API key
            </button>
          </>
        )
      }
    >
      <form
        className="settings-form"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ remove: false });
        }}
      >
        <label>
          {name} API key
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            value={token}
            onChange={(event) => setToken(event.currentTarget.value)}
            maxLength={256}
            disabled={save.isPending || !status.data?.encryptionAvailable}
            required
          />
        </label>
        <div className="settings-actions">
          <button
            className="btn btn-primary"
            disabled={
              save.isPending ||
              !token.trim() ||
              !status.data?.encryptionAvailable
            }
          >
            {status.data?.configured ? "Replace key" : "Connect to " + name}
          </button>
          {(status.data?.configured || status.data?.loadError) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={save.isPending}
              onClick={() => save.mutate({ remove: true })}
            >
              Remove saved key
            </button>
          )}
        </div>
      </form>
      {status.data?.configured && (
        <p role="status" className="settings-success">
          {name} connected.
        </p>
      )}
      {status.data && !status.data.encryptionAvailable && (
        <p role="alert" className="settings-warning">
          Secure storage is unavailable.
        </p>
      )}
      {(save.isError || status.isError || status.data?.loadError) && (
        <p role="alert" className="settings-error">
          {save.error?.message.replace(
            /^Error invoking remote method '[^']+': Error: /,
            "",
          ) ?? "Could not read the saved connection."}
        </p>
      )}
    </SettingsBlock>
  );
}
