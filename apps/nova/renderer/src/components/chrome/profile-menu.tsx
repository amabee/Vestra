import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleUserRound } from "lucide-react";
import { Link } from "react-router";
import { MoreMenu } from "@/components/ui/more-menu";
import { bridge } from "@/lib/bridge";

const accountKey = ["anilist-account"];

/** Account status plus the destinations that do not need a permanent link. */
export function ProfileMenu({
  links,
}: {
  links: readonly { to: string; label: string }[];
}) {
  const cache = useQueryClient();
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);
  useEffect(
    () =>
      bridge.anilistAccount.onChanged((value) => {
        cache.setQueryData(accountKey, value);
      }),
    [cache],
  );
  const status = useQuery({
    queryKey: accountKey,
    queryFn: bridge.anilistAccount.status,
    retry: false,
    refetchInterval: (query) =>
      ["waiting", "connecting"].includes(query.state.data?.login?.phase ?? "")
        ? 2000
        : 30000,
  });
  const action = useMutation({
    mutationFn: (kind: "sign-in" | "cancel" | "disconnect") => {
      if (kind === "sign-in") return bridge.anilistAccount.signIn();
      if (kind === "cancel") return bridge.anilistAccount.cancelSignIn();
      return bridge.anilistAccount.disconnect();
    },
    onSuccess: (value) => cache.setQueryData(accountKey, value),
    onSettled: () => cache.invalidateQueries({ queryKey: accountKey }),
  });
  const value = status.data;
  const pending = ["waiting", "connecting"].includes(value?.login?.phase ?? "");
  const avatar = value?.user?.avatar;
  const name = value?.connected ? value.user?.name : undefined;
  return (
    <MoreMenu
      label={name ? `Menu, signed in as ${name}` : "Menu"}
      className="cine-avatar"
      panelClassName="cine-profile"
      icon={
        avatar && avatar !== failedAvatar ? (
          <img
            src={avatar}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setFailedAvatar(avatar)}
          />
        ) : name ? (
          <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
        ) : (
          <CircleUserRound size={22} strokeWidth={1.6} aria-hidden="true" />
        )
      }
    >
      <nav aria-label="More destinations">
        {links.map((link) => (
          <Link key={link.to} to={link.to} data-close>
            {link.label}
          </Link>
        ))}
      </nav>
      <div className="cine-profile-account">
        <p className="break-words font-medium">
          {value?.connected ? value.user?.name : "AniList"}
        </p>
        <p role="status" className="my-2 text-xs text-base-content/75">
          {status.isPending
            ? "Checking account…"
            : value?.connected
              ? "Connected to AniList"
              : pending
                ? "Approve access in your browser. Vestra will connect automatically."
                : value?.needsReconnect
                  ? "Your session expired. Sign in again to reconnect."
                  : "Sign in to back up your anime and manga lists."}
        </p>
        {(status.isError ||
          action.isError ||
          value?.login?.message ||
          (value && !value.encryptionAvailable) ||
          value?.login?.configured === false) && (
          <p role="alert" className="my-2 text-xs text-warning">
            {value?.login?.message ||
              (value && !value.encryptionAvailable
                ? "Secure account storage is unavailable."
                : value?.login?.configured === false
                  ? "Update Vestra to enable AniList sign-in."
                  : "Could not complete the account request. Please try again.")}
          </p>
        )}
        <div className="grid gap-1">
          {!value?.connected && (
            <button
              className="btn btn-primary btn-sm"
              disabled={
                status.isPending ||
                action.isPending ||
                pending ||
                !value?.encryptionAvailable ||
                value?.login?.configured === false
              }
              onClick={() => action.mutate("sign-in")}
            >
              {value?.login?.phase === "connecting"
                ? "Finishing sign-in…"
                : pending
                  ? "Waiting for AniList…"
                  : value?.needsReconnect
                    ? "Reconnect with AniList"
                    : "Sign in with AniList"}
            </button>
          )}
          {pending && (
            <button
              className="btn btn-ghost btn-sm"
              disabled={action.isPending}
              onClick={() => action.mutate("cancel")}
            >
              Cancel sign-in
            </button>
          )}
          <Link
            className="btn btn-ghost btn-sm"
            to="/settings?section=connections"
            data-close
          >
            Account & backup settings
          </Link>
          {(value?.connected || value?.needsReconnect || value?.loadError) && (
            <button
              className="btn btn-ghost btn-sm"
              disabled={action.isPending}
              onClick={() => action.mutate("disconnect")}
            >
              Disconnect AniList
            </button>
          )}
        </div>
      </div>
    </MoreMenu>
  );
}
