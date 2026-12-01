import SwiftUI

enum RowDensity: String, CaseIterable, Identifiable {
    case comfortable
    case compact

    var id: String { rawValue }

    var label: String {
        switch self {
        case .comfortable: "Comfortable"
        case .compact: "Compact"
        }
    }
}

/// Where a row lives; decides its time label and swipe actions.
enum RowMode {
    case open
    case snoozed
    case archived
}

/// Snooze durations offered after tapping Snooze. `nil` minutes = wake now.
struct SnoozeOption: Hashable {
    let minutes: Int?
    let label: String

    static let standard = [
        SnoozeOption(minutes: 10, label: "10m"),
        SnoozeOption(minutes: 60, label: "1h"),
        SnoozeOption(minutes: 60 * 24, label: "24h"),
    ]

    static func options(forSnoozed snoozed: Bool) -> [SnoozeOption] {
        snoozed ? [SnoozeOption(minutes: nil, label: "now")] + standard : standard
    }
}

/// Queue row: text only. Everything is native so it feels like Mail:
/// - tap opens the session (native row highlight)
/// - swipe right archives (full swipe), swipe left reveals Pin + Snooze
/// - press and hold lifts the row into a native context menu with a preview
struct ItemRowView: View {
    let item: AttnItem
    let mode: RowMode
    let density: RowDensity
    let agentName: String?
    let haptics: Haptics
    let onTap: () -> Void
    let onPeek: () -> Void
    let onOpenSession: () -> Void
    let onArchive: () -> Void
    let onTogglePin: () -> Void
    let onSnooze: (Int?) -> Void

    @State private var showSnoozeOptions = false

    var body: some View {
        Button(action: onTap) { content }
            .opacity(mode == .snoozed ? 0.6 : mode == .archived ? 0.62 : 1)
            .contextMenu {
                menuItems
            } preview: {
                ItemPreview(item: item, agentName: agentName)
            }
            .swipeActions(edge: .leading, allowsFullSwipe: true) {
                Button(action: onArchive) {
                    Label(
                        mode == .archived ? "Restore" : "Archive",
                        systemImage: mode == .archived ? "arrow.uturn.backward" : "archivebox"
                    )
                }
                .tint(DS.Color.swipePrimary)
            }
            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                if mode != .archived {
                    Button(action: onTogglePin) {
                        Label(item.isPinned ? "Unpin" : "Pin", systemImage: item.isPinned ? "pin.slash" : "pin")
                    }
                    .tint(DS.Color.swipePrimary)

                    if !item.isPinned {
                        Button {
                            showSnoozeOptions = true
                        } label: {
                            Label("Snooze", systemImage: "clock")
                        }
                        .tint(DS.Color.swipeSecondary)
                    }
                }
            }
            .confirmationDialog("Snooze", isPresented: $showSnoozeOptions, titleVisibility: .hidden) {
                ForEach(SnoozeOption.options(forSnoozed: mode == .snoozed), id: \.self) { option in
                    Button(option.minutes == nil ? "Wake now" : "Snooze \(option.label)") {
                        haptics.fire(.snoozePicked)
                        onSnooze(option.minutes)
                    }
                }
            }
            .accessibilityElement(children: .combine)
            .accessibilityAction(named: mode == .archived ? "Restore" : "Archive", onArchive)
            .modifier(OpenRowActions(mode: mode, item: item, onTogglePin: onTogglePin, onSnooze: onSnooze))
    }

    private var content: some View {
        VStack(alignment: .leading, spacing: DS.Space.xs) {
            HStack(alignment: .firstTextBaseline, spacing: DS.Space.sm) {
                Text(item.text)
                    .font(DS.Font.body.weight(.medium))
                    .foregroundStyle(DS.Color.fg1)
                    .lineLimit(density == .compact ? 1 : 2)
                    .truncationMode(.tail)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)

                Text(timeLabel)
                    .font(DS.Font.time)
                    .foregroundStyle(DS.Color.fg3)
                    .lineLimit(1)
                    .frame(minWidth: 24, alignment: .trailing)
            }

            if density == .comfortable, let snippet = item.contextSnippet {
                Text(snippet)
                    .font(DS.Font.caption)
                    .foregroundStyle(DS.Color.fg2)
                    .lineLimit(1)
                    .truncationMode(.tail)
            }
        }
        .padding(.top, density == .compact ? DS.Space.rowVerticalCompact : 5)
        .padding(.bottom, density == .compact ? DS.Space.rowVerticalCompact : 7)
        .padding(.horizontal, DS.Space.rowHorizontal)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var menuItems: some View {
        Button(action: onPeek) {
            Label("View details", systemImage: "doc.text")
        }
        if item.parsedURL != nil {
            Button(action: onOpenSession) {
                Label("Open session", systemImage: "arrow.up.forward.app")
            }
        }
        if mode != .archived {
            Button(action: onTogglePin) {
                Label(item.isPinned ? "Unpin" : "Pin", systemImage: item.isPinned ? "pin.slash" : "pin")
            }
            if !item.isPinned {
                Menu {
                    ForEach(SnoozeOption.options(forSnoozed: mode == .snoozed), id: \.self) { option in
                        Button(option.minutes == nil ? "Wake now" : option.label) {
                            haptics.fire(.snoozePicked)
                            onSnooze(option.minutes)
                        }
                    }
                } label: {
                    Label("Snooze", systemImage: "clock")
                }
            }
        }
        Button(action: onArchive) {
            Label(
                mode == .archived ? "Restore" : "Archive",
                systemImage: mode == .archived ? "arrow.uturn.backward" : "archivebox"
            )
        }
    }

    private var timeLabel: String {
        if mode == .snoozed, let label = item.snoozeRemainingLabel { return label }
        return item.relativeTime
    }
}

/// VoiceOver equivalents of the left-swipe actions.
private struct OpenRowActions: ViewModifier {
    let mode: RowMode
    let item: AttnItem
    let onTogglePin: () -> Void
    let onSnooze: (Int?) -> Void

    func body(content: Content) -> some View {
        if mode == .archived {
            content
        } else {
            content
                .accessibilityAction(named: item.isPinned ? "Unpin" : "Pin", onTogglePin)
                .accessibilityAction(named: "Snooze 1 hour") { onSnooze(60) }
        }
    }
}

/// What lifts out of the list on press-and-hold: calm eyebrow, clear headline, and formatted context.
struct ItemPreview: View {
    let item: AttnItem
    let agentName: String?

    var body: some View {
        VStack(alignment: .leading, spacing: DS.Space.md) {
            VStack(alignment: .leading, spacing: DS.Space.xs) {
                HStack(spacing: DS.Space.xs) {
                    Text(meta)
                        .font(DS.Font.caption)
                        .foregroundStyle(DS.Color.fg3)
                        .lineLimit(1)
                    Spacer(minLength: DS.Space.sm)
                    Text(item.relativeTime)
                        .font(DS.Font.time)
                        .foregroundStyle(DS.Color.fg3)
                }
                Text(item.text)
                    .font(DS.Font.title)
                    .tracking(DS.Tracking.title)
                    .foregroundStyle(DS.Color.fg1)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let context = item.context?.trimmingCharacters(in: .whitespacesAndNewlines), !context.isEmpty {
                MarkdownBlocksView(source: context)
            }
        }
        .padding(DS.Space.xl)
        .frame(width: 340, alignment: .leading)
        .background(DS.Color.container)
    }

    private var meta: String {
        [agentName, item.source, item.project]
            .compactMap { $0 }
            .reduce(into: [String]()) { acc, part in
                if !part.isEmpty && !acc.contains(part) { acc.append(part) }
            }
            .joined(separator: " · ")
    }
}
