import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { type AttnItem, formatRelativeTime, resolveOpenUrl } from "../api.js";
import { SNOOZE_PRESETS } from "./QueueItemRow.js";

interface ContextPeekDialogProps {
  item: AttnItem | null;
  onClose: () => void;
  onOpenLink: (item: AttnItem) => void;
  onToggleDone: (item: AttnItem) => void;
  onSnooze: (item: AttnItem, minutes: number | null) => void;
  onDelete: (item: AttnItem) => void;
}

export function ContextPeekDialog({
  item,
  onClose,
  onOpenLink,
  onToggleDone,
  onSnooze,
  onDelete,
}: ContextPeekDialogProps) {
  return (
    <Dialog
      open={Boolean(item)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog-content dialog-peek">
        {item ? (
          <>
            <div className="dialog-header">
              <div>
                <DialogTitle className="dialog-title">{item.text}</DialogTitle>
                <DialogDescription className="dialog-desc">
                  {[
                    item.source,
                    item.project,
                    item.kind === "question" ? "Question" : "Update",
                    formatRelativeTime(item.createdAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </DialogDescription>
              </div>
              <DialogClose className="btn btn-sm btn-ghost" aria-label="Close">
                Esc
              </DialogClose>
            </div>

            <div className="peek-scroll">
              {item.context ?? "No extra context provided by the agent."}
            </div>

            {item.url ? <p className="peek-url">{resolveOpenUrl(item.url)}</p> : null}

            <div className="peek-footer">
              {item.status === "open" ? (
                <div className="peek-snooze-bar">
                  <span className="peek-snooze-label">Snooze</span>
                  {SNOOZE_PRESETS.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onSnooze(item, p.minutes);
                        onClose();
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div />
              )}

              <div className="dialog-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-ghost btn-danger"
                  onClick={() => {
                    onDelete(item);
                    onClose();
                  }}
                >
                  Delete
                </button>
                {item.context ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      navigator.clipboard?.writeText(item.context ?? "").catch(() => {});
                    }}
                  >
                    Copy
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    onToggleDone(item);
                    onClose();
                  }}
                >
                  {item.status === "open" ? "Archive" : "Restore"}
                </button>
                {item.url ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => {
                      onOpenLink(item);
                      onClose();
                    }}
                  >
                    Open Session
                  </button>
                ) : null}
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
