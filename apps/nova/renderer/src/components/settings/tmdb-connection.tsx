import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { bridge } from "@/lib/bridge";
import { SettingsBlock } from "./controls";

export function TmdbConnection() {
  const client = useQueryClient();
  const status = useQuery({
    queryKey: ["tmdb-credentials"],
    queryFn: bridge.settings.tmdbStatus,
  });
  const [accessToken, setAccessToken] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [message, setMessage] = useState("");
  const save = useMutation({
    mutationFn: bridge.settings.saveTmdb,
    onSuccess: async (_, value) => {
      setAccessToken("");
      setApiKey("");
      setMessage(
        value
          ? "TMDb credentials saved. The new configuration applies immediately."
          : "Saved credentials removed. Environment configuration applies if present.",
      );
      await client.invalidateQueries();
    },
  });
  const connected = status.data?.configured;
  return (
    <SettingsBlock
      title="TMDb connection"
      keywords="films movies tv shows series catalogue credentials api key token"
      note={
        <>
          Films and TV shows come from TMDb. Get a free token from{" "}
          <a
            href="https://www.themoviedb.org/settings/api"
            target="_blank"
            rel="noreferrer"
          >
            your TMDb account
          </a>
          . It is encrypted on this computer.
        </>
      }
    >
      <p
        role="status"
        className="settings-state"
        data-state={connected ? "on" : "off"}
      >
        {status.isPending
          ? "Checking connection…"
          : connected
            ? `Configured through ${status.data?.source}`
            : "Not configured"}
      </p>
      {status.data?.loadError && (
        <p role="alert" className="settings-warning">
          Saved credentials could not be opened. Enter them again or remove the
          saved connection.
        </p>
      )}
      {status.error && (
        <p role="alert" className="settings-error">
          Could not read connection settings.
        </p>
      )}
      <form
        className="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          setMessage("");
          save.mutate({ accessToken, apiKey });
        }}
      >
        <label>
          API Read Access Token
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder="Recommended"
            disabled={save.isPending}
          />
        </label>
        <label>
          API key (v3)
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="Or use a v3 key"
            disabled={save.isPending}
          />
        </label>
        <div className="settings-actions">
          <button
            className="btn btn-primary"
            disabled={
              save.isPending ||
              !status.data?.encryptionAvailable ||
              !(accessToken.trim() || apiKey.trim())
            }
          >
            {save.isPending ? "Saving…" : "Save connection"}
          </button>
          {(status.data?.saved || status.data?.loadError) && (
            <button
              type="button"
              className="btn btn-ghost"
              disabled={save.isPending}
              onClick={() => {
                setMessage("");
                save.mutate(null);
              }}
            >
              Remove saved credentials
            </button>
          )}
        </div>
      </form>
      {status.data && !status.data.encryptionAvailable && (
        <p role="alert" className="settings-warning">
          Secure storage is unavailable. Configure TMDB_ACCESS_TOKEN or
          TMDB_API_KEY in the environment.
        </p>
      )}
      {save.error && (
        <p role="alert" className="settings-error">
          {save.error.message}
        </p>
      )}
      {message && (
        <p role="status" className="settings-success">
          {message}
        </p>
      )}
    </SettingsBlock>
  );
}
