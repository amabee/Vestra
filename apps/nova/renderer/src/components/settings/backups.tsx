import { useEffect, useState, type ReactNode } from "react";
import { Check, CircleAlert } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Settings, SettingsPatch } from "@vestra/types";
import { Dialog } from "@/components/ui/dialog";
import { bridge } from "@/lib/bridge";
import type {
  BackupCounts,
  BackupInfo,
  BackupOverview,
  BackupPart,
} from "../../../../shared/backups";
import { SettingRow, SettingsGroup, ToggleRow } from "./controls";
import { useSettingMatch } from "./search";

const backupsKey = ["backups"];
const SHOWN = 4;

const clock = (time: number) =>
  new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
/** "today", "yesterday" or the date. */
function dayName(time: number) {
  const day = new Date(time);
  const now = new Date();
  const back = (days: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  if (day.toDateString() === back(0).toDateString()) return "today";
  if (day.toDateString() === back(1).toDateString()) return "yesterday";
  return day.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(day.getFullYear() !== now.getFullYear() && { year: "numeric" }),
  });
}
const when = (time: number) => `${dayName(time)} at ${clock(time)}`;
const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const count = (value: number, one: string) =>
  `${value.toLocaleString()} ${one}${value === 1 ? "" : "s"}`;

function contents(counts: BackupCounts, now: BackupCounts): ReactNode {
  const difference = counts.titles - now.titles;
  return (
    <>
      {count(counts.titles, "title")} in your library,{" "}
      {difference ? (
        <span className="backup-difference">
          {Math.abs(difference).toLocaleString()}{" "}
          {difference > 0 ? "more" : "fewer"} than now
        </span>
      ) : (
        "the same as now"
      )}
    </>
  );
}

export function BackupsPanel({
  settings,
  update,
}: {
  settings: Settings;
  update: (patch: SettingsPatch) => void;
}) {
  const cache = useQueryClient();
  const { data, error, refetch } = useQuery({
    queryKey: backupsKey,
    queryFn: bridge.backups.list,
    staleTime: 0,
  });
  useEffect(
    () =>
      bridge.backups.onChanged(
        () => void cache.invalidateQueries({ queryKey: backupsKey }),
      ),
    [cache],
  );
  const [chosen, setChosen] = useState<BackupInfo | null>(null);
  const backUp = useMutation({
    mutationFn: bridge.backups.create,
    onSuccess: (value) => cache.setQueryData(backupsKey, value),
  });
  const undo = useMutation({ mutationFn: bridge.backups.restore });
  const restored = data?.restored;

  return (
    <>
      {restored && (
        <div
          className="cine-notice backup-notice"
          role={restored.ok ? "status" : "alert"}
        >
          <p>
            {!restored.ok
              ? "That copy could not be restored. Everything is as it was before."
              : restored.id === "chosen.vestrabackup"
                ? "Vestra now has what was in your backup file."
                : `Vestra is back to how it was ${when(restored.createdAt)}.`}
          </p>
          {restored.ok && (
            <button
              type="button"
              className="btn"
              disabled={undo.isPending || undo.isSuccess}
              onClick={() =>
                undo.mutate({ id: restored.undoId, parts: restored.parts })
              }
            >
              {undo.isPending || undo.isSuccess ? "Restarting…" : "Undo"}
            </button>
          )}
        </div>
      )}
      {(error || backUp.error || undo.error) && (
        <div className="cine-notice backup-notice" role="alert">
          <p>
            {error
              ? "Your copies could not be read."
              : backUp.error
                ? "The copy could not be made. Check that your disk has space."
                : "That copy could not be opened."}
          </p>
          {error && (
            <button
              type="button"
              className="btn"
              onClick={() => void refetch()}
            >
              Try again
            </button>
          )}
        </div>
      )}
      <section className="ui-group">
        <div className="ui-panel">
          {data ? (
            <LatestRow
              data={data}
              busy={backUp.isPending}
              backUp={() => backUp.mutate()}
            />
          ) : (
            // Holds the space, so the page does not jump when it arrives.
            !error && <div className="settings-row backup-latest" />
          )}
          <BackupPreferences settings={settings} update={update} />
        </div>
      </section>
      {data && data.backups.length > 0 && (
        <SettingsGroup
          title="Restore an earlier day"
          note="Bring back your lists, progress and settings the way they were."
        >
          <EarlierDays data={data} restore={setChosen} />
        </SettingsGroup>
      )}
      <BackupFile open={setChosen} />
      {chosen && data && (
        <RestoreDialog
          backup={chosen}
          now={data.now}
          onClose={() => setChosen(null)}
        />
      )}
    </>
  );
}

function LatestRow({
  data,
  busy,
  backUp,
}: {
  data: BackupOverview;
  busy: boolean;
  backUp: () => void;
}) {
  if (!useSettingMatch("Back up now")) return null;
  const last = data.backups[0];
  const Icon = data.failed || !last ? CircleAlert : Check;
  return (
    <div className="settings-row backup-latest">
      <Icon size={44} strokeWidth={1.8} aria-hidden="true" />
      <span className="ui-copy" role="status">
        <span className="ui-label">
          {data.failed
            ? "Today’s copy could not be made"
            : !last
              ? "Nothing is backed up yet"
              : data.current
                ? "Everything is backed up"
                : `Backed up ${dayName(last.createdAt)}`}
        </span>
        <span className="ui-hint">
          {last
            ? data.current || data.failed
              ? `Last copy ${when(last.createdAt)}, kept on this computer`
              : `At ${clock(last.createdAt)}, kept on this computer. Newer changes are not in it yet.`
            : "Copies are kept on this computer."}
        </span>
      </span>
      <button type="button" className="btn" disabled={busy} onClick={backUp}>
        {busy ? "Backing up…" : "Back up now"}
      </button>
    </div>
  );
}

function BackupPreferences({
  settings,
  update,
}: {
  settings: Settings;
  update: (patch: SettingsPatch) => void;
}) {
  return (
    <ToggleRow
      label="Back up automatically"
      description="Once a day while Vestra is open. Keeps the last 7 days, then one a week for a month."
      checked={settings.app.autoBackup}
      change={(autoBackup) => update({ app: { autoBackup } })}
    />
  );
}

function EarlierDays({
  data,
  restore,
}: {
  data: BackupOverview;
  restore: (backup: BackupInfo) => void;
}) {
  const [all, setAll] = useState(false);
  const canShowMore = useSettingMatch("Show older copies");
  const { backups, now, restored } = data;
  const older = backups.length - SHOWN;
  // The day alone is enough until two copies share it.
  const name = ({ createdAt }: BackupInfo) => {
    const day = dayName(createdAt);
    const plain =
      !/^(today|yesterday)$/.test(day) &&
      backups.filter((row) => dayName(row.createdAt) === day).length === 1;
    return capital(plain ? day : `${day}, ${clock(createdAt)}`);
  };
  return (
    <>
      {(all ? backups : backups.slice(0, SHOWN)).map((backup) => {
        const here = restored?.ok && restored.id === backup.id;
        return (
          <SettingRow
            key={backup.id}
            label={name(backup)}
            description={
              here ? (
                "Restored just now"
              ) : backup.kind === "before" ? (
                <>
                  Saved just before restoring.{" "}
                  {count(backup.counts.titles, "title")} in your library
                </>
              ) : (
                contents(backup.counts, now)
              )
            }
          >
            {!here && (
              <button
                type="button"
                className="btn"
                aria-label={`Restore ${name(backup)}`}
                onClick={() => restore(backup)}
              >
                Restore
              </button>
            )}
          </SettingRow>
        );
      })}
      {older > 0 && canShowMore && (
        <div className="settings-row backup-more">
          <button
            type="button"
            className="ui-link"
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all
              ? "Show fewer"
              : `Show ${older} older ${older === 1 ? "copy" : "copies"}`}
          </button>
        </div>
      )}
    </>
  );
}

function BackupFile({ open }: { open: (backup: BackupInfo) => void }) {
  const save = useMutation({ mutationFn: bridge.backups.exportFile });
  const choose = useMutation({
    mutationFn: bridge.backups.chooseFile,
    onSuccess: (backup) => backup && open(backup),
  });
  return (
    <BackupFilePreferences
      saving={save.isPending}
      choosing={choose.isPending}
      saved={
        save.error
          ? "The file could not be saved. Try another folder."
          : save.data
            ? "Saved. Copy it to your other computer and open it there."
            : ""
      }
      failed={
        choose.error
          ? "That file is not a Vestra backup, or it is damaged."
          : ""
      }
      save={() => save.mutate()}
      choose={() => choose.mutate()}
    />
  );
}

function BackupFilePreferences(props: {
  saving: boolean;
  choosing: boolean;
  saved: string;
  failed: string;
  save: () => void;
  choose: () => void;
}) {
  return (
    <SettingsGroup title="Move to another computer">
      <SettingRow
        label="Save a backup file"
        description={
          <span role="status">
            {props.saved ||
              "Everything above in one file. Sign-ins and downloaded videos are left out."}
          </span>
        }
      >
        <button
          type="button"
          className="btn"
          disabled={props.saving}
          onClick={props.save}
        >
          Save file
        </button>
      </SettingRow>
      <SettingRow
        label="Use a backup file"
        description={
          <span role="status">
            {props.failed || "Choose a file you saved from Vestra."}
          </span>
        }
      >
        <button
          type="button"
          className="btn"
          disabled={props.choosing}
          onClick={props.choose}
        >
          Choose file
        </button>
      </SettingRow>
    </SettingsGroup>
  );
}

function RestoreDialog({
  backup,
  now,
  onClose,
}: {
  backup: BackupInfo;
  now: BackupCounts;
  onClose: () => void;
}) {
  const fromFile = backup.id === "chosen.vestrabackup";
  const { counts } = backup;
  const [parts, setParts] = useState<BackupPart[]>([
    "lists",
    "progress",
    "extensions",
  ]);
  const { data: account } = useQuery({
    queryKey: ["anilist-account"],
    queryFn: bridge.anilistAccount.status,
  });
  const restore = useMutation({ mutationFn: bridge.backups.restore });
  // The app closes a moment after this succeeds.
  const busy = restore.isPending || restore.isSuccess;
  const rows: [BackupPart, string, string][] = [
    [
      "lists",
      "Lists and playlists",
      `${count(counts.titles, "title")} and ${count(counts.playlists, "playlist")}. You have ${count(now.titles, "title")} now.`,
    ],
    [
      "progress",
      "Progress and history",
      `Where you stopped in ${counts.places.toLocaleString()} episodes and chapters`,
    ],
    [
      "extensions",
      "Extensions",
      !counts.extensions
        ? "None were installed"
        : fromFile
          ? `${counts.extensions.toLocaleString()} installed. They arrive switched off, so only the ones you trust run.`
          : `${counts.extensions.toLocaleString()} installed, with their permissions`,
    ],
    ["settings", "Settings", "Theme, playback and library folders"],
  ];
  const day = dayName(backup.createdAt);
  return (
    <Dialog
      title={
        fromFile
          ? "Use this backup file?"
          : /^(today|yesterday)$/.test(day)
            ? `Restore ${day}’s copy?`
            : `Restore the copy from ${day}?`
      }
      subtitle={`Saved ${new Date(backup.createdAt).toLocaleDateString([], {
        weekday: "long",
        month: "long",
        day: "numeric",
      })} at ${clock(backup.createdAt)}`}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          {restore.error && (
            <p role="alert" className="ui-error">
              This copy could not be opened. Nothing was changed.
            </p>
          )}
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-autofocus
            disabled={busy || !parts.length}
            onClick={() => restore.mutate({ id: backup.id, parts })}
          >
            {busy ? "Restarting…" : "Restore"}
          </button>
        </>
      }
    >
      <div className="backup-parts">
        {rows.map(([part, title, hint]) => (
          <label key={part}>
            <span className="ui-copy">
              <span className="ui-label">{title}</span>
              <span className="ui-hint">{hint}</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="ui-switch"
              aria-label={title}
              disabled={busy}
              checked={parts.includes(part)}
              onChange={(event) =>
                setParts(
                  event.target.checked
                    ? [...parts, part]
                    : parts.filter((row) => row !== part),
                )
              }
            />
          </label>
        ))}
      </div>
      <p className="ui-hint">
        Vestra saves how things are now first, so you can undo this. It restarts
        to finish.
      </p>
      {account?.connected && parts.includes("lists") && (
        <p className="ui-hint">
          Your AniList account is not changed. Titles that come from it keep
          following it.
        </p>
      )}
    </Dialog>
  );
}
