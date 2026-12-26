import { Link } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  CircleOff,
  Copy,
} from "lucide-react";
import { bridge } from "@/lib/bridge";
import { SettingsBlock } from "./controls";
import { ReportProblem } from "@/components/report-problem";
import {
  PlaybackFailure,
  playbackIssue,
} from "../../../../shared/playback-errors";
function newerStable(current: string, candidate: string): boolean {
  const parse = (value: string) =>
    /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/.test(value)
      ? value.split(".").map(Number)
      : null;
  const a = parse(current),
    b = parse(candidate);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return b[i]! > a[i]!;
  }
  return false;
}
export function SourceHealthPanel() {
  const updates = useMutation({
    mutationFn: async () => {
      const [installed, catalogue] = await Promise.all([
        bridge.extensions.installed(),
        bridge.extensions.browse(),
      ]);
      const found: Record<string, string> = {};
      for (const record of installed) {
        const candidates = catalogue.entries.filter(
          (entry) =>
            entry.id === record.id && entry.registryUrl === record.registryUrl,
        );
        for (const candidate of candidates)
          if (
            newerStable(
              found[`ext-${record.id}`] ?? record.version,
              candidate.version,
            )
          )
            found[`ext-${record.id}`] = candidate.version;
      }
      return { versions: found, partial: catalogue.errors.length > 0 };
    },
  });
  const health = useQuery({
    queryKey: ["source-health"],
    queryFn: bridge.app.sourceHealth,
    staleTime: 15000,
  });
  return (
    <SettingsBlock
      title="Source health"
      keywords="extension updates errors diagnostics loaded"
      note="Whether each extension is loaded, and how its last stream went since Vestra opened."
      actions={
        <button
          type="button"
          className="btn btn-ghost"
          disabled={health.isFetching}
          onClick={() => void health.refetch()}
        >
          <RefreshCw
            className={health.isFetching ? "animate-spin" : ""}
            aria-hidden="true"
          />
          Refresh
        </button>
      }
    >
      {health.isPending && (
        <p role="status" className="settings-hint">
          Reading extension status…
        </p>
      )}
      {health.error && (
        <p role="alert" className="settings-hint">
          Could not read extension status. Try refreshing.
        </p>
      )}
      {health.data?.length === 0 && (
        <p className="settings-hint">No extensions installed yet.</p>
      )}
      {!!health.data?.length && (
        <ul className="settings-sources">
          {health.data.map((row) => {
            const failed = row.observation?.state === "failed";
            const update = updates.data?.versions[row.id];
            const tone = !row.enabled
              ? "off"
              : !row.loaded || failed || row.needsReview
                ? "warning"
                : "good";
            const Icon = {
              off: CircleOff,
              warning: AlertTriangle,
              good: CheckCircle2,
            }[tone];
            return (
              <li key={row.id}>
                <Icon data-tone={tone} aria-hidden="true" />
                <div className="settings-copy">
                  <p className="settings-label">{row.name}</p>
                  <p className="settings-hint">
                    {row.kind === "compatibility"
                      ? "Compatibility import"
                      : row.kind === "service"
                        ? "Service connection"
                        : "Vestra extension"}
                    {row.version ? `, version ${row.version}` : ""}
                  </p>
                  {row.observation && (
                    <p className="settings-hint">
                      {failed
                        ? playbackIssue(
                            new PlaybackFailure(
                              row.observation.code ?? "unknown",
                            ),
                          ).message
                        : "Found a working stream."}{" "}
                      {new Date(row.observation.at).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  )}
                </div>
                <span className="settings-tag" data-tone={tone}>
                  {!row.enabled
                    ? "Disabled"
                    : !row.loaded
                      ? "Unavailable"
                      : update
                        ? `Update ${update} available`
                        : row.needsReview
                          ? "Needs review"
                          : failed
                            ? "Last stream failed"
                            : "Loaded"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="settings-actions">
        <button
          className="btn"
          disabled={updates.isPending}
          onClick={() => updates.mutate()}
        >
          {updates.isPending
            ? "Checking registries…"
            : "Check extension updates"}
        </button>
        <Link className="btn btn-ghost" to="/extensions">
          Manage extensions
        </Link>
      </div>
      {updates.error && (
        <p role="alert" className="settings-error">
          Could not check extension updates. Try again.
        </p>
      )}
      {updates.data && (
        <p role="status" className="settings-hint">
          {Object.keys(updates.data.versions).length
            ? "New versions are available. Review updates in Extensions."
            : "No newer stable versions found for matching native registry listings."}
          {updates.data.partial ? " Some registries could not be reached." : ""}
        </p>
      )}
    </SettingsBlock>
  );
}
export function PlaybackDiagnosticsPanel() {
  const events = useQuery({
    queryKey: ["playback-diagnostics"],
    queryFn: bridge.app.playbackDiagnostics,
    staleTime: 0,
  });
  const copy = useMutation({ mutationFn: bridge.app.copyPlaybackDiagnostics });
  return (
    <SettingsBlock
      title="Playback diagnostics"
      keywords="errors logs copy report failures"
      note="The latest 50 failures, kept until Vestra closes. Video links, file paths and credentials are removed."
      actions={
        <>
          <ReportProblem area="Playback" />
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void events.refetch()}
            disabled={events.isFetching}
          >
            <RefreshCw
              className={events.isFetching ? "animate-spin" : ""}
              aria-hidden="true"
            />
            Refresh
          </button>
          <button
            type="button"
            className="btn"
            disabled={copy.isPending || !events.data?.length}
            onClick={() => copy.mutate()}
          >
            <Copy aria-hidden="true" />
            Copy report
          </button>
        </>
      }
    >
      {copy.isSuccess && (
        <p role="status" className="settings-success">
          Report copied. Review it before sharing.
        </p>
      )}
      {(copy.error || events.error) && (
        <p role="alert" className="settings-error">
          Could not read or copy the report. Try again.
        </p>
      )}
      {events.isPending && (
        <p role="status" className="settings-hint">
          Loading diagnostics…
        </p>
      )}
      {events.data?.length === 0 && (
        <p className="settings-hint">
          No playback failures recorded in this session.
        </p>
      )}
      {events.data?.map((row) => (
        <details key={row.id} className="settings-event">
          <summary>
            <time>{new Date(row.at).toLocaleTimeString()}</time>
            {row.stage}: {row.code}
          </summary>
          <p data-selectable>{row.detail}</p>
        </details>
      ))}
    </SettingsBlock>
  );
}
