import { X } from "lucide-react";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { usePresence } from "../hooks.js";

export interface ShortcutEntry {
  keys: string;
  hint: string;
  description: string;
}

interface ShortcutHelpDialogProps {
  /** The shortcuts that could run when help was asked for; null keeps the dialog closed. */
  shortcuts: ShortcutEntry[] | null;
  onClose: () => void;
}

export function ShortcutHelpDialog({ shortcuts, onClose }: ShortcutHelpDialogProps) {
  const { rendered, closing } = usePresence(shortcuts);
  return (
    <Dialog
      open={rendered !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop className="scrim" data-closing={closing} />
      <DialogContent className="sheet sheet-shortcuts" data-closing={closing}>
        <div className="sheet-header">
          <DialogTitle className="sheet-title">Keyboard shortcuts</DialogTitle>
          <DialogClose className="icon-btn" aria-label="Close">
            <X size={18} />
          </DialogClose>
        </div>
        <dl className="shortcut-list">
          {(rendered ?? []).map((s) => (
            <div key={s.keys} className="shortcut-row">
              <dt>{s.description}</dt>
              <dd>
                <kbd className="kbd">{s.hint}</kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
