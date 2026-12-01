import { useState } from "react";
import { AlarmClockOff, Archive, ArchiveRestore, ArrowUpRight, Clock, Pin, PinOff, X } from "lucide-react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import { type AttnItem, formatRelativeTime } from "../api.js";
import { usePresence } from "../hooks.js";
import { Markdown } from "./Markdown.js";
import { SNOOZE_PRESETS, snoozeMinutes } from "./QueueItemRow.js";
import { SegmentedControl } from "./SegmentedControl.js";

interface ContextPeekDialogProps {
  item: AttnItem | null;
  agentName: (item: AttnItem) => string | null;
  onClose: () => void;
  onOpenLink: (item: AttnItem) => void;
  onToggleDone: (item: AttnItem) => void;
  onTogglePin: (item: AttnItem) => void;
  onSnooze: (item: AttnItem, minutes: number | null) => void;
}

export function ContextPeekDialog({
  item,
  agentName,
  onClose,
  onOpenLink,
  onToggleDone,
  onTogglePin,
  onSnooze,
}: ContextPeekDialogProps) {
  const { rendered, closing } = usePresence(item);
  const [snoozePicking, setSnoozePicking] = useState(false);
  const [pickingFor, setPickingFor] = useState<string | null>(null);

  if (rendered && pickingFor !== rendered.id) {
    setPickingFor(rendered.id);
    setSnoozePicking(false);
  }

  const open = rendered !== null;
  const isOpenItem = rendered?.status === "open";
  const pinned = rendered?.pinnedAt != null;
  const snoozed = Boolean(rendered?.snoozedUntil && rendered.snoozedUntil > Date.now());

  const agent = rendered ? agentName(rendered) : null;
  const originParts = rendered
    ? [agent, rendered.source, rendered.project].filter(
        (part, index, all): part is string => Boolean(part) && all.indexOf(part) === index
      )
    : [];
  const relativeTime = rendered ? formatRelativeTime(rendered.createdAt) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogBackdrop className="scrim" data-closing={closing || rendered === null} />
      <DialogContent className="sheet sheet-peek" data-closing={closing || rendered === null}>
        {rendered ? (
          <>
            <div className="sheet-header peek-header">
              <div className="peek-heading">
                <DialogDescription className="peek-meta">
                  {originParts.map((part, index) => (
                    <span key={index}>
                      {index > 0 ? <span className="peek-sep" aria-hidden="true"> · </span> : null}
                      {part}
                    </span>
                  ))}
                  {relativeTime ? (
                    <>
                      {originParts.length > 0 ? <span className="peek-sep" aria-hidden="true"> · </span> : null}
                      <span className="peek-time">{relativeTime}</span>
                    </>
                  ) : null}
                </DialogDescription>
                <DialogTitle className="sheet-title">{rendered.text}</DialogTitle>
              </div>
              <DialogClose className="icon-btn peek-close" aria-label="Close">
                <X size={16} />
              </DialogClose>
            </div>

            {rendered.context ? (
              <div className="peek-scroll">
                <Markdown source={rendered.context} />
              </div>
            ) : null}

            <div className="peek-footer">
              {rendered.url ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  title={rendered.url}
                  onClick={() => {
                    onOpenLink(rendered);
                    onClose();
                  }}
                >
                  <span>Open session</span>
                  <ArrowUpRight size={15} aria-hidden="true" />
                </button>
              ) : null}

              <div className="peek-tools">
                {snoozePicking ? (
                  <SegmentedControl
                    ariaLabel="Snooze for"
                    options={SNOOZE_PRESETS}
                    onChange={(value) => {
                      onSnooze(rendered, snoozeMinutes(value));
                      onClose();
                    }}
                  />
                ) : (
                  <>
                    {isOpenItem ? (
                      <button
                        type="button"
                        className="icon-btn"
                        title={pinned ? "Unpin" : "Pin"}
                        aria-label={pinned ? "Unpin" : "Pin"}
                        onClick={() => {
                          onTogglePin(rendered);
                          onClose();
                        }}
                      >
                        {pinned ? <PinOff size={18} /> : <Pin size={18} />}
                      </button>
                    ) : null}
                    {isOpenItem && !pinned ? (
                      snoozed ? (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Unsnooze"
                          aria-label="Unsnooze"
                          onClick={() => {
                            onSnooze(rendered, null);
                            onClose();
                          }}
                        >
                          <AlarmClockOff size={18} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          title="Snooze"
                          aria-label="Snooze"
                          onClick={() => setSnoozePicking(true)}
                        >
                          <Clock size={18} />
                        </button>
                      )
                    ) : null}
                    <button
                      type="button"
                      className="icon-btn"
                      title={isOpenItem ? "Archive" : "Restore"}
                      aria-label={isOpenItem ? "Archive" : "Restore"}
                      onClick={() => {
                        onToggleDone(rendered);
                        onClose();
                      }}
                    >
                      {isOpenItem ? <Archive size={18} /> : <ArchiveRestore size={18} />}
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
