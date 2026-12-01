import {
  AlarmClockOff,
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Eye,
  Pin,
  PinOff,
} from "lucide-react";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
  createMenuController,
} from "@ui-sdk/react/menu";
import type { AttnItem } from "../api.js";
import type { LeaveDirection } from "./QueueItemRow.js";

/** One snooze menu shared by every row's Snooze button; the row passes its item as payload. */
export const snoozeMenu = createMenuController<AttnItem>();

/** One row menu, opened by right-click or Shift+F10 on a queue row. */
export const rowMenu = createMenuController<AttnItem>();

const SNOOZE_CHOICES = [
  { minutes: 10, label: "10 minutes", short: "10m" },
  { minutes: 60, label: "1 hour", short: "1h" },
  { minutes: 60 * 24, label: "24 hours", short: "24h" },
] as const;

interface RowMenusProps {
  onOpen: (item: AttnItem) => void;
  onPeek: (item: AttnItem) => void;
  onArchive: (item: AttnItem, direction: LeaveDirection) => void;
  onTogglePin: (item: AttnItem) => void;
  onSnooze: (item: AttnItem, minutes: number | null, direction?: LeaveDirection) => void;
}

function SnoozeItems() {
  return SNOOZE_CHOICES.map((choice) => (
    <MenuItem key={choice.minutes} value={`snooze:${choice.minutes}`} className="menu-item">
      <span className="menu-item-label">{choice.label}</span>
      <span className="menu-hint">{choice.short}</span>
    </MenuItem>
  ));
}

export function RowMenus({ onOpen, onPeek, onArchive, onTogglePin, onSnooze }: RowMenusProps) {
  function run(item: AttnItem | undefined, value: string) {
    if (!item) return;
    if (value.startsWith("snooze:")) onSnooze(item, Number(value.slice("snooze:".length)), "left");
    else if (value === "unsnooze") onSnooze(item, null);
    else if (value === "open") onOpen(item);
    else if (value === "peek") onPeek(item);
    else if (value === "pin") onTogglePin(item);
    else if (value === "archive") onArchive(item, "right");
  }

  return (
    <>
      <Menu controller={snoozeMenu} onAction={(value) => run(snoozeMenu.getPayload(), value)}>
        <MenuContent<AttnItem> className="menu" align="end" sideOffset={6} finalFocus="none">
          <MenuGroup>
            <MenuGroupLabel className="menu-label">Snooze for</MenuGroupLabel>
            <SnoozeItems />
          </MenuGroup>
        </MenuContent>
      </Menu>

      <Menu controller={rowMenu} onAction={(value) => run(rowMenu.getPayload(), value)}>
        <MenuContent<AttnItem> className="menu" finalFocus="none">
          {(state) => {
            const item = state.payload;
            if (!item) return null;
            const archived = item.status !== "open";
            const pinned = item.pinnedAt != null;
            const snoozed = Boolean(item.snoozedUntil && item.snoozedUntil > Date.now());
            return (
              <>
                <MenuItem value="peek" className="menu-item" shortcut="Space">
                  <Eye className="menu-icon" size={15} aria-hidden="true" />
                  <span className="menu-item-label">Peek</span>
                </MenuItem>
                {item.url ? (
                  <MenuItem value="open" className="menu-item" shortcut="Enter">
                    <ArrowUpRight className="menu-icon" size={15} aria-hidden="true" />
                    <span className="menu-item-label">Open session</span>
                  </MenuItem>
                ) : null}
                {archived ? null : (
                  <>
                    <MenuSeparator className="menu-separator" />
                    <MenuItem value="pin" className="menu-item" shortcut="p">
                      {pinned ? (
                        <PinOff className="menu-icon" size={15} aria-hidden="true" />
                      ) : (
                        <Pin className="menu-icon" size={15} aria-hidden="true" />
                      )}
                      <span className="menu-item-label">{pinned ? "Unpin" : "Pin"}</span>
                    </MenuItem>
                    {pinned ? null : snoozed ? (
                      <MenuItem value="unsnooze" className="menu-item" shortcut="s">
                        <AlarmClockOff className="menu-icon" size={15} aria-hidden="true" />
                        <span className="menu-item-label">Unsnooze</span>
                      </MenuItem>
                    ) : (
                      <MenuSub>
                        <MenuSubTrigger className="menu-item">
                          <Clock className="menu-icon" size={15} aria-hidden="true" />
                          <span className="menu-item-label">Snooze</span>
                          <ChevronRight className="menu-hint" size={14} aria-hidden="true" />
                        </MenuSubTrigger>
                        <MenuSubContent className="menu">
                          <SnoozeItems />
                        </MenuSubContent>
                      </MenuSub>
                    )}
                  </>
                )}
                <MenuItem value="archive" className="menu-item" shortcut="e">
                  {archived ? (
                    <ArchiveRestore className="menu-icon" size={15} aria-hidden="true" />
                  ) : (
                    <Archive className="menu-icon" size={15} aria-hidden="true" />
                  )}
                  <span className="menu-item-label">{archived ? "Restore" : "Archive"}</span>
                </MenuItem>
              </>
            );
          }}
        </MenuContent>
      </Menu>
    </>
  );
}
