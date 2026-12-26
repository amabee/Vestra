import { Dialog } from "@/components/ui/dialog";
import { PluginPanelView } from "./plugin-panel-view";

/** A plugin panel about one title, opened over its details page. */
export function PluginToolDialog({
  id,
  panelId,
  label,
  animeId,
  mangaId,
  onClose,
}: {
  id: string;
  panelId: string;
  label: string;
  animeId?: number;
  mangaId?: number;
  onClose: () => void;
}) {
  return (
    <Dialog
      title={label}
      wide
      closeLabel={
        mangaId === undefined ? "Close anime tool" : "Close manga tool"
      }
      onClose={onClose}
    >
      <PluginPanelView
        id={id}
        panelId={panelId}
        title={label}
        animeId={animeId}
        mangaId={mangaId}
        embedded
      />
    </Dialog>
  );
}
