import type { ReactNode } from "react";
import type { AttnItem } from "../api.js";
import type { ItemGroup } from "../grouping.js";
import { type LeaveDirection, QueueItemRow, type RowVariant } from "./QueueItemRow.js";

export interface RowHandlers {
  activeId: string | null;
  leaving: ReadonlyMap<string, LeaveDirection>;
  newIds: ReadonlySet<string>;
  swipeOpenId: string | null;
  setSwipeOpenId: (id: string | null) => void;
  onFocusRow: (item: AttnItem) => void;
  onOpen: (item: AttnItem) => void;
  onPeek: (item: AttnItem) => void;
  onArchive: (item: AttnItem, direction: LeaveDirection) => void;
  onTogglePin: (item: AttnItem) => void;
  onSnooze: (item: AttnItem, minutes: number | null, direction?: LeaveDirection) => void;
}

interface QueueSectionProps {
  /** Omit to render the rows without a heading (e.g. under the Archived toggle). */
  label?: ReactNode;
  ariaLabel: string;
  groups: ItemGroup[];
  variant: RowVariant;
  timeLabel: (item: AttnItem) => string;
  handlers: RowHandlers;
}

export function QueueSection({ label, ariaLabel, groups, variant, timeLabel, handlers }: QueueSectionProps) {
  if (groups.length === 0) return null;
  return (
    <section className="queue-section" data-variant={variant} aria-label={ariaLabel}>
      {label ? <h2 className="section-label">{label}</h2> : null}
      <ul className="groups">
        {groups.map((group) => (
          <li
            key={group.key}
            className="group"
            data-collapsed={group.items.every((it) => handlers.leaving.has(it.id))}
          >
            <div className="group-inner">
              {group.project ? (
                <div className="group-label-wrap">
                  <div className="group-label">{group.project}</div>
                </div>
              ) : null}
              <ul className="group-rows">
                {group.items.map((item) => (
                  <QueueItemRow
                    key={item.id}
                    item={item}
                    variant={variant}
                    timeLabel={timeLabel(item)}
                    active={handlers.activeId === item.id}
                    leaving={handlers.leaving.get(item.id) ?? null}
                    isNew={handlers.newIds.has(item.id)}
                    swipeOpen={handlers.swipeOpenId === item.id}
                    onSwipeOpenChange={(open) =>
                      handlers.setSwipeOpenId(open ? item.id : handlers.swipeOpenId === item.id ? null : handlers.swipeOpenId)
                    }
                    onFocusRow={() => handlers.onFocusRow(item)}
                    onOpen={handlers.onOpen}
                    onPeek={handlers.onPeek}
                    onArchive={handlers.onArchive}
                    onTogglePin={handlers.onTogglePin}
                    onSnooze={handlers.onSnooze}
                  />
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
