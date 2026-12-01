import { X } from "lucide-react";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { usePresence } from "../hooks.js";

export interface ShortcutEntry {
  keys: string;
  description: string;
}

export interface ShortcutGroup {
  label: string;
  items: ShortcutEntry[];
}

interface ShortcutHelpDialogProps {
  shortcuts: ShortcutGroup[] | null;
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
        <div className="sheet-header settings-header">
          <DialogTitle className="sheet-title">Keyboard shortcuts</DialogTitle>
          <DialogClose className="icon-btn peek-close" aria-label="Close">
            <X size={16} />
          </DialogClose>
        </div>
        <div className="shortcut-groups">
          {(rendered ?? []).map((group) => (
            <section key={group.label} className="shortcut-group">
              <h3 className="shortcut-group-label">{group.label}</h3>
              <dl className="shortcut-list">
                {group.items.map((s) => (
                  <div key={s.keys} className="shortcut-row">
                    <dt>{s.description}</dt>
                    <dd>
                      <kbd className="kbd">{s.keys}</kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
