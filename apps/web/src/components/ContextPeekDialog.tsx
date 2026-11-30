import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { type AttnItem, formatRelativeTime, resolveOpenUrl } from "../api.js";

interface ContextPeekDialogProps {
  item: AttnItem | null;
  onClose: () => void;
  onOpenLink: (item: AttnItem) => void;
  onToggleDone: (item: AttnItem) => void;
  onDelete: (item: AttnItem) => void;
}

export function ContextPeekDialog({
  item,
  onClose,
  onOpenLink,
  onToggleDone,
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
      <DialogContent className="dialog-content">
        {item ? (
          <>
            <div className="dialog-header">
              <div>
                <DialogTitle className="dialog-title">{item.text}</DialogTitle>
                <DialogDescription className="dialog-desc">
                  {[
                    item.kind === "question" ? "Question" : "Update",
                    item.source,
                    item.project,
                    formatRelativeTime(item.createdAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </DialogDescription>
              </div>
              <DialogClose className="icon-btn" aria-label="Close preview">
                Esc
              </DialogClose>
            </div>

            <div className="peek-context">
              {item.context ?? "No extra context provided by the agent."}
            </div>

            {item.url ? <p className="peek-url">{resolveOpenUrl(item.url)}</p> : null}

            <div className="dialog-actions">
              <button
                type="button"
                className="btn btn-danger"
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
                  className="btn"
                  onClick={() => {
                    navigator.clipboard?.writeText(item.context ?? "").catch(() => {});
                  }}
                >
                  Copy
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onToggleDone(item);
                  onClose();
                }}
              >
                {item.status === "open" ? "Mark Done" : "Reopen"}
              </button>
              {item.url ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    onOpenLink(item);
                    onClose();
                  }}
                >
                  Open Session
                </button>
              ) : null}
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
