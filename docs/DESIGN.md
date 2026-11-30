# attn design system — "Graphite"

Calm, monochrome, fast. The queue is ink on paper. **No accent hue at all. Red appears only for destructive actions and errors.**

Applies to `apps/web` (CSS custom properties) and `apps/ios` (a `DS` namespace in Swift). Both platforms use the same token names.

**Status:** everything here is decided unless a section is marked *Proposed*. Open questions are listed at the end.

## Principles

1. **Monochrome.** Neutrals do everything. Red = destructive or error, and nothing else gets a hue, including the primary button.
2. **Few type roles.** 7 roles replace the ~11 ad-hoc sizes in use today. If a new screen needs an 8th, the screen should change, not the scale.
3. **Fill only.** Surfaces separate by background fill alone: no borders on panels, no drop shadows anywhere. Borders exist only on inputs and secondary buttons. Floating sheets get a scrim behind them, not a shadow.
4. **Motion is physical.** Things that move use springs with a slight overshoot; color and press feedback stay instant. All movement stops under Reduce Motion.
5. **Same tokens on both platforms.** A token name in CSS matches the Swift name exactly.
6. **iOS is native first.** On iPhone, use the system's own controls wherever one exists (List swipe actions, context menus, navigation bar, sheets) so it feels exactly like Mail or Messages. On iOS 26+ the chrome uses **Liquid Glass**: the navigation bar and its buttons, toasts, and system sheets. Content (the queue itself) stays flat, fill-only.

## Color

| Token | Light | Dark | Use |
|---|---|---|---|
| `canvas` | `#FFFFFF` | `#0E0E10` | Page / screen background |
| `container` | `#F5F7FA` | `#1A1A1D` | Sheets, peek, toasts, settings groups. Light is a faint cool "mist" |
| `control` | `#ECEFF3` | `#232327` | Segmented track, disabled fill, chips, Snooze swipe button |
| `hover` | `#F3F5F8` | `#1F1F22` | Row hover / pressed |
| `raised` | `#FFFFFF` | `#2C2C31` | Anything nested inside a `container` panel: inputs, prompt preview, segmented thumb |
| `borderSubtle` | `#E8E8EB` | `#26262A` | Rare dividers only (e.g. between settings rows) |
| `borderStrong` | `#D4D4D8` | `#3A3A3F` | Inputs, secondary buttons |
| `fg1` | `#18181B` | `#EDEDEF` | Primary text, headlines |
| `fg2` | `#63636B` | `#A0A0A8` | Secondary text, context line |
| `fg3` | `#9B9BA3` | `#6B6B73` | Meta: project, time, section labels |
| `accent` | `#18181B` | `#EDEDEF` | Primary button fill, focus ring base |
| `onAccent` | `#FFFFFF` | `#0E0E10` | Text on `accent` |
| `danger` | `#D92D20` | `#F2555A` | Revoke, delete, errors |

Derived:
- `ring` = `accent` at 35% alpha (light) / 40% (dark), 2px, 2px offset.
- `scrim` = black at 25% (light) / 50% (dark) behind sheets and the peek. With no shadows, the scrim is what lifts a sheet off the queue.
- **No success/green token.** "Done" and "connected" use `fg2` plus a check glyph. Today's `--success` / `--warning` and `Color.green` / `.orange` go away.
- The old periwinkle `#7B83EB` / `#8B93F7` and orange `#E8913A` are removed, along with any question/amber color.

iOS: define these as asset-catalog colors with Any/Dark appearances (`DS.Color.fg1`, …). Don't use `Color(.systemBackground)` and friends, so both platforms render identical values.

## Typography

Web: **Geist** + **Geist Mono**, self-hosted via the `@fontsource-variable/geist` and `@fontsource-variable/geist-mono` npm packages (no Google Fonts round-trip). iOS: **SF Pro / SF Mono** through Dynamic Type text styles, so system text sizing keeps working.

| Role | Web (size/line, weight) | iOS | Use |
|---|---|---|---|
| `title` | 20/28, 600, −0.02em | `.title3.weight(.semibold)` | Screen titles ("Agents") |
| `heading` | 15/22, 600, −0.01em | `.headline` | Sheet titles, section headers in dialogs |
| `body` | 14/20, 400 | `.callout` (16pt) | Item headline, paragraphs |
| `bodyStrong` | 14/20, 500–600 | `.callout.weight(.semibold)` | Button labels, peek header agent name |
| `caption` | 12/16, 400 | `.footnote` | Context line, helper text |
| `label` | 11/16, 500, +0.06em, UPPERCASE | `.caption2.weight(.medium)` + tracking | Section labels |
| `mono` | 12/16, 400 | `.caption.monospaced()` | Times, IDs, keys, durations |

Wordmark `attn`: 16, 600, −0.02em (lowercase, never a logo image).

## Spacing, radius, elevation

**Spacing scale (pt/px):** `2 · 4 · 8 · 12 · 16 · 20 · 24 · 32`. Off-scale values in use today (7, 10, 14, 18, 22) snap to the nearest step.

- Screen side gutter: 16 (phone), 24 (≥ 640px web).
- Row padding: 6 vertical (comfortable) / 11 vertical (compact) × 12 horizontal inside a group. Gap between groups: 16. Rows inset 4 from the gutter so the hover fill doesn't touch the edge.
- Gap between sections: 24.

**Radius (soft):** `xs 8` (segment thumb, chips) · `sm 12` (buttons, inputs, segmented track, swipe buttons) · `md 16` (row hover/press, settings groups) · `lg 22` (sheets, peek, toasts use full pill). iOS uses `.continuous` corner style everywhere.

**Elevation: none.** No shadows in either theme. Sheets and the peek are `container`-filled and sit over a `scrim`; toasts are `container`-filled pills.

## Motion (springy)

| Token | Web | iOS | Use |
|---|---|---|---|
| `fast` | 120ms ease-out | `.snappy(duration: 0.14)` | Hover, press, color changes. Never springs |
| `spring` | 350ms `cubic-bezier(.34,1.45,.64,1)` | `.spring(response: 0.35, dampingFraction: 0.78)` | Row insert/remove, swipe settle, density switch, group gap closing |
| `sheet` | 400ms `cubic-bezier(.34,1.3,.64,1)` | `.spring(response: 0.4, dampingFraction: 0.82)` | Peek / sheets / toasts in |
| `exit` | 180ms ease-in | `.easeIn(duration: 0.18)` | Anything leaving (sheet down, toast out). Exits never overshoot |

- Pressed row: `hover` fill + scale 0.985 with `fast`, released with `spring`.
- Archive: row slides out in the swipe direction, then the space closes with `spring`.
- New item arrives: fades in + slides 8px down with `spring`.
- Toast: drops 14px from the top with `sheet`, leaves with `exit`.
- Peek: rises from the bottom with `sheet`; scrim fades with `fast`.
- `prefers-reduced-motion` / `accessibilityReduceMotion`: opacity cross-fades only, 150ms, no transforms or overshoot.

## Components

### Row identity: text only
- **No agent names, no icons, no dots, no question marker.** Being in the queue already means it needs your attention. Every row is weighted the same, with no read/unread or question/update styling. The `kind` field is ignored by the UI.
- The project name (comfortable, once per group) and the time are the only metadata. The agent name and source app appear in the long-press peek header.
- Archiving (swipe or "done") is how an item leaves the queue. Nothing else changes how a row looks, except snooze.

### Groups: spacing only
- Items from the same agent session (matched by `url`) sit together as a group. Items without a `url` are groups of one.
- **The only visual grouping is whitespace:** rows inside a group sit tight (4px vertical padding) on the same left edge, and groups are separated by a 16px gap. No cards, borders, counts, or expand/collapse.
- Groups are ordered by their newest item; items within a group are newest first.
- Archiving the last item in a group closes the gap with `spring` motion.

### Queue row — comfortable (default)
```
billing-api
Run the prod migration now or wait for review?     2m
Staging passed in 1.4s · zero locks
Staging migration passed                           8m
Rollback script ready

attn
Snooze shipped on web and iOS                     14m
Swipe left for 10m / 1h / 24h
```
- Group label: project `caption` `fg3`, once at the top of each group. Omitted when there's no project.
- Headline `body` `fg1`, max 2 lines, with the time (`mono` 11/16 `fg3`) right-aligned on its first line.
- Context line `caption` `fg2`, 1 line, truncated. Omitted if the agent sent no context.
- No leading column; text aligns with the section label.

### Queue row — compact
```
Run the prod migration now or wait for re…   2m
Staging migration passed                     8m
Started migration dry-run on staging        21m

Snooze shipped on web and iOS               14m
```
Grid `1fr · auto`, gap 8. Headline `body` `fg1`, truncated, then the time. No project label, so groups are marked only by the gap. Long-press peek is how you get context here.

### Time
Relative time in `mono` 11/16 `fg3`, right-aligned in a min-24px slot ("2m", "14m", "3h"). Snoozed rows show "in 45m".

### Density toggle
- Default **comfortable**. Setting: Settings → "Row density: Comfortable / Compact" (segmented control).
- Stored per device: `localStorage["attn.density"]` (wrapped in try/catch) on web, `@AppStorage("density")` on iOS.
- Switching animates row height with `spring`. Scroll position stays anchored to the top visible item.

### Pinning
- Pinned items move to a `PINNED` section above `NEEDS YOUR ATTENTION`, using the same row style and gap grouping. Newest pin is on top.
- Pinned items are never auto-hidden or snoozed; you remove them by swiping left again (the button reads Unpin) or by archiving them.
- Toast: "Pinned · Undo". Haptic: `.impact(weight: .light)`.
- Data: needs a `pinnedAt` timestamp on items (server + both clients).

### Sections
`PINNED` (only if any) → `NEEDS YOUR ATTENTION` → `SNOOZED (n)` (rows at 60% opacity, time shows "in 45m") → `ARCHIVED (n) ›` toggle. The archive is a collapsible section that expands in place at the bottom of the queue (chevron rotates 90°), never a separate page. The first section sits clear of the top bar (no overlap with the bar's fade). Grouped and ordered as described under Groups.

### Theme
Follows the system light/dark setting. No in-app override.

### UI icons
SF Symbols on iOS, Lucide on web. Line style, 16–18px, `fg2` (or `fg1` when active). Icons appear only on controls (settings, archive, snooze, open), never in queue rows.

### Empty queue
Blank. No illustration, no copy, no section label: just the top bar on an empty `canvas`.

### Toasts: top capsule
- A neutral capsule centered under the status bar / top edge: `container` fill, radius full, no border or shadow. Contents: a Lucide/SF Symbol icon (15px, `fg1`), the message in `bodyStrong` at 12.5–13px, then an action in `fg2` 600 weight ("Undo", "Retry").
- Drops 14px + fades in (`sheet`), leaves with `exit`. On iOS 26+ the capsule is Liquid Glass instead of the `container` fill. Stays 4s, then fades out. One at a time: a new toast replaces the current one. Swipe up to dismiss.
- Errors use the same capsule with the icon in `danger`, and stay until dismissed or retried.
- Messages: "Archived · Undo", "Snoozed for 1h · Undo", "Offline, not archived · Retry".

### Haptics: rich (iOS `sensoryFeedback`; none on web)
| Moment | Feedback |
|---|---|
| Long-press preview opens | `.impact(weight: .medium)` |
| Swipe crosses the commit threshold (and back) | `.selection` |
| Item archived | `.impact(flexibility: .soft, intensity: 0.7)` |
| Snooze duration picked | `.selection`, then `.impact(flexibility: .soft)` on commit |
| Pin / unpin | `.impact(weight: .light)` |
| Undo | `.impact(weight: .light)` |
| Error toast | `.error` |
| New item arrives while the app is open | `.impact(flexibility: .soft, intensity: 0.5)` |
All of these respect the system haptics setting. Don't fire on scroll or on load.

### Answering questions
attn doesn't answer questions and doesn't mark them. Tapping any item opens the agent's session, and you answer there. There's no reply API and no quick-reply buttons; the `reply` field in the data model goes unused.

### Buttons
| Variant | Fill | Text | Border |
|---|---|---|---|
| Primary | `accent` | `onAccent` | none |
| Secondary | `canvas` | `fg1` | 1px `borderStrong` |
| Ghost | none | `fg2` | none, `hover` fill on hover |
| Destructive | none | `danger` | none, confirm on second tap |
| Disabled | `container` | `fg3` | none |

Height 34 (web) / 44 hit target (iOS, visual 34). Radius `sm`. Label is `bodyStrong` at 13px. A loading state swaps in a 12px spinner and keeps the width.

### Segmented control (snooze 10m/1h/24h, density)
Track `control`, radius `sm`, 2px inset. Thumb `canvas`, radius `xs`, no border. Labels `mono` 12, `fg2` → `fg1` when selected.

### Input
Height 34, radius `sm`, 1px `borderStrong`, placeholder `fg3`, focus = `ring`.

### Context peek (long-press / hard press)
**Closing:** a sheet stays hidden after its exit animation until it unmounts, so it never flashes back as an empty box.

**iOS:** the native context menu. The row lifts, the background blurs, and a preview card shows agent · project · time, the headline in `heading`, and the agent's context. The menu below it: Open session, Pin/Unpin, Snooze ▸ (10m / 1h / 24h submenu), Archive/Restore. No custom overlay.

**Web:** `container` surface, radius `lg`, no shadow, over the `scrim`. Max height 70% of the viewport, scrolls inside. Header: agent · project · time (line 1 style), then headline in `heading`. The context body renders the agent's markdown in `body` / `fg2`, with steps as a tight list. Footer: primary "Open session", then ghost icon buttons for Pin, Snooze and Archive. Rises with `sheet` motion over the `scrim`.

### Swipe actions (iOS + touch web)
- **iOS uses native List `.swipeActions`** for Mail-identical physics, rubber-banding and haptics. Buttons are the system's full-height rectangles with white glyphs on monochrome tints: `swipePrimary` (light `#18181B` / dark `#3F3F46`) for Archive and Pin, `swipeSecondary` (light `#8A8A93` / dark `#2A2A2F`) for Snooze. Snooze opens a native action sheet (10m / 1h / 24h). Tap uses the native row highlight.
- **Swipe right:** Archive (full swipe commits).
- **Swipe left:** reveals two buttons, **Pin** (filled `fg1` with an `onAccent` pin glyph) and **Snooze** (`control` fill, clock glyph, which then opens the 10m / 1h / 24h segmented control). Buttons are 46px wide, radius `sm`, 6px apart.
- No colored swipe backgrounds.
- Web: the same actions appear on row hover as ghost icon buttons (pin, clock, archive) at the right edge, replacing the time.

### Top bar / nav (current, not yet re-decided)
**iOS:** native navigation bar, title "attn" inline-large on the left, Agents (`person.2`) and Settings (`gearshape`) as toolbar icons on the right; Liquid Glass on iOS 26+.

**Web:** Wordmark left, `Agents` text button + settings glyph right, both `fg2` → `fg1` on hover. No bar background and no divider; content scrolls under a `canvas` fade on iOS.

### Agents screen
- **Add an agent** is one `container` panel. It holds a Name field and an **Access** choice as a vertical radio list, one option per line with a short hint: *Post only* (default), *Post + read its own*, *Post + read everything*, *Full access: can also archive items*. Never a horizontal segmented picker. No default-project field. Primary button: "Create invite".
- **Invite ready replaces the form in the same panel**, not a second box: "Invite for {name}", "Single use · expires in 15 min", one line saying it works in any agent, the prompt preview (`mono` on the raised surface), then primary "Copy setup prompt", ghost "Copy raw link", and "Done" to return to the form.
- **One setup prompt for every agent.** There is no Local/Web choice: the claim page the link returns already explains setup for local coding agents, agents with a skills folder, and memory-only bots, so the agent picks what fits. The server returns `setupPrompt` (and mirrors it into the old `botPrompt`/`localAgentPrompt` fields for older clients).
- Surfaces nested inside a panel (inputs, prompt preview, segmented thumb, disabled buttons) use the **raised** surface (light `#FFFFFF`, dark `#2C2C31`), never `canvas`, so they never look like holes through to the page.
- **Lists below:** `PENDING INVITES`, `CONNECTED AGENTS`. Rows show the name, status/last active, access level, and Revoke/Remove (Remove needs a second tap). No status dots.
- Wording: permissions say "post" and "read", never "write" or role names.

## Open decisions

1. **Agents screen rows:** the list below the panel is restyled but not yet redesigned.
2. **When an item leaves the queue:** only when swiped away/archived, or also when opened?
3. **`kind` field:** keep it in the API but drop "question/update" from the agent skill, since the UI ignores it?
4. **Peek content:** which Markdown agents may use (headings, code, links, lists), and a length cap.
5. **Top bar:** keep wordmark + Agents + settings, or an iOS large title.
6. **Web:** click/keyboard equivalent of long-press, keyboard shortcuts (j/k, Enter, e, p, s), desktop column width.
7. **Notifications:** push (all items, or none), and whether the app badge shows a count.
8. **App icon and wordmark.**

## Migration notes (from the current code)

- Web `styles.css`: replace the `:root` block with the tokens above. Map `--bg`→`canvas`, `--bg-subtle`→`container`, `--bg-hover`→`hover`, `--fg-secondary`→`fg2`, `--fg-tertiary`→`fg3`, delete `--dot-unread`, `--dot-question` and all unread/dot/question styles (`seenAt` and `kind` no longer affect rendering). Delete `--success` and `--warning`. Collapse hard-coded radii (6/8/10/999) onto the radius scale and transitions onto the motion tokens.
- iOS: add `DesignSystem.swift` (`DS.Color`, `DS.Font`, `DS.Space`, `DS.Radius`, `DS.Motion`) and colors in `Assets.xcassets`. Replace the 4× `Color(red: 0.482…)`, 2× `Color(red: 0.91…)`, `Color.red/.orange/.green`, the 3× `.system(size: 11…)`, and off-scale paddings/spacings.
- Add the density setting to `SettingsView.swift` and the web Settings/Connect surface.
- Data: add `pinnedAt` to items (API, `AttnItem.swift`, web `api.ts`). Group by `url` on the client.
- Remove the unread dot, question styling, and any card/border/shadow styles on rows and panels.
