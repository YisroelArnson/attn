import SwiftUI
import UIKit

struct QueueView: View {
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @Bindable var store: AttnStore

    @AppStorage("density") private var density: RowDensity = .comfortable

    @State private var showArchived = false
    @State private var showAgents = false
    @State private var showSettings = false
    @State private var peekItem: AttnItem?
    /// Re-evaluates snooze expiry and relative times while the app stays open.
    @State private var clock = Date()

    var body: some View {
        NavigationStack {
            content
                .background(DS.Color.canvas.ignoresSafeArea())
                .navigationTitle("attn")
                .toolbarTitleDisplayMode(.inlineLarge)
                .toolbar {
                    ToolbarItemGroup(placement: .topBarTrailing) {
                        if store.isConfigured {
                            Button { showAgents = true } label: {
                                Label("Agents", systemImage: "person.2")
                            }
                        }
                        Button { showSettings = true } label: {
                            Label("Settings", systemImage: "gearshape")
                        }
                    }
                }
        }
        .overlay(alignment: .top) { toastLayer }
        .dsHaptics(store.haptics)
        .tint(DS.Color.fg1)
        .sheet(isPresented: $showAgents) {
            AgentsView(store: store)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView(store: store)
        }
        .sheet(item: $peekItem) { item in
            ContextPeekSheet(
                item: item,
                agentName: store.agentName(for: item),
                haptics: store.haptics,
                onOpenSession: { openItemURL(item) },
                onTogglePin: { store.togglePin(item) },
                onSnooze: { minutes in store.snooze(item, minutes: minutes) },
                onToggleArchive: { store.toggleStatus(item) }
            )
            .presentationDetents([.medium, .large])
            .presentationDragIndicator(.visible)
            .presentationBackground(DS.Color.container)
        }
        .task(id: store.serverURL) {
            await store.refresh(force: true)
            await store.loadAgentsQuietly()
        }
        .task(id: "\(store.serverURL)|poll") {
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(4))
                if scenePhase == .active, store.isConfigured {
                    await store.refresh()
                }
                if Date().timeIntervalSince(clock) >= 30 {
                    clock = Date()
                }
            }
        }
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase == .active {
                clock = Date()
                Task { await store.refresh() }
            }
        }
    }

    // MARK: - Content

    @ViewBuilder
    private var content: some View {
        if !store.isConfigured {
            unconfiguredView
        } else if store.isLoading && store.items.isEmpty && store.doneItems.isEmpty {
            ProgressView()
                .tint(DS.Color.fg3)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        } else {
            queueList
        }
    }

    private var queueList: some View {
        let entries = buildEntries(now: clock)
        return List {
            ForEach(entries) { entry in
                entryView(entry)
                    .listRowInsets(entry.insets)
                    .listRowSeparator(.hidden)
                    .listRowBackground(DS.Color.canvas)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .environment(\.defaultMinListRowHeight, 0)
        .contentMargins(.bottom, DS.Space.xxxl, for: .scrollContent)
        .scrollIndicators(.hidden)
        .refreshable {
            await store.refresh(force: true)
        }
        .animation(DS.Motion.spring(reduceMotion), value: entries.map(\.id))
        .animation(DS.Motion.spring(reduceMotion), value: density)
    }

    @ViewBuilder
    private func entryView(_ entry: QueueEntry) -> some View {
        switch entry {
        case .sectionLabel(_, let title, _):
            Text(title)
                .dsLabel()
                .accessibilityAddTraits(.isHeader)

        case .groupLabel(_, let title, _):
            Text(title)
                .font(DS.Font.caption.weight(.medium))
                .foregroundStyle(DS.Color.fg3)
                .lineLimit(1)

        case .emptyState(let hasAgents):
            VStack(alignment: .leading, spacing: DS.Space.md) {
                Text(hasAgents ? "All clear" : "No agents connected yet")
                    .font(DS.Font.body)
                    .foregroundStyle(DS.Color.fg3)
                if !hasAgents {
                    Button("Connect an agent") { showAgents = true }
                        .buttonStyle(DSButtonStyle(variant: .secondary))
                }
            }
            .padding(.top, DS.Space.lg)

        case .spacer(_, let height):
            Color.clear
                .frame(height: height)
                .accessibilityHidden(true)

        case .row(let item, let mode):
            ItemRowView(
                item: item,
                mode: mode,
                density: density,
                agentName: store.agentName(for: item),
                haptics: store.haptics,
                onTap: { handleTap(item) },
                onPeek: { peekItem = item },
                onOpenSession: { openItemURL(item) },
                onArchive: { store.toggleStatus(item) },
                onTogglePin: { store.togglePin(item) },
                onSnooze: { minutes in store.snooze(item, minutes: minutes) }
            )

        case .archivedToggle(let count, _):
            Button {
                withAnimation(DS.Motion.spring(reduceMotion)) {
                    showArchived.toggle()
                }
            } label: {
                HStack(spacing: DS.Space.xs) {
                    Text("Archived (\(count))")
                        .dsLabel()
                    Image(systemName: "chevron.right")
                        .font(DS.Font.label)
                        .foregroundStyle(DS.Color.fg3)
                        .rotationEffect(.degrees(showArchived ? 90 : 0))
                    Spacer(minLength: 0)
                }
                .frame(minHeight: 32)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(showArchived ? "Hide archived" : "Show archived, \(count) items")
        }
    }

    // MARK: - Sections & groups

    /// PINNED → NEEDS YOUR ATTENTION → SNOOZED (n) → ARCHIVED (n) toggle, expanding in place.
    private func buildEntries(now: Date) -> [QueueEntry] {
        var entries: [QueueEntry] = []

        func addSection(_ key: String, title: String?, groups: [ItemGroup], mode: RowMode) {
            guard !groups.isEmpty else { return }
            if let title {
                entries.append(.sectionLabel(
                    id: "section-\(key)",
                    title: title,
                    topPadding: entries.isEmpty ? DS.Space.sm : DS.Space.sectionGap
                ))
            }
            for (index, group) in groups.enumerated() {
                let gap: CGFloat = index == 0 ? 0 : DS.Space.xl
                if density == .comfortable, let project = group.project {
                    entries.append(.groupLabel(id: "group-\(key)-\(group.id)", title: project, topPadding: gap))
                } else if gap > 0 {
                    entries.append(.spacer(id: "gap-\(key)-\(group.id)", height: gap))
                }
                for item in group.items {
                    entries.append(.row(item: item, mode: mode))
                }
            }
        }

        let nowMs = now.timeIntervalSince1970 * 1000.0
        let open = store.items.filter { $0.status == .open }
        let pinned = open.filter(\.isPinned)
        let snoozed = open.filter { !$0.isPinned && ($0.snoozedUntil ?? 0) > nowMs }
        let active = open.filter { !$0.isPinned && ($0.snoozedUntil ?? 0) <= nowMs }

        addSection("pinned", title: "Pinned", groups: ItemGroup.make(pinned, sortKey: { $0.pinnedAt ?? 0 }), mode: .open)
        addSection("attention", title: "Needs your attention", groups: ItemGroup.make(active), mode: .open)
        addSection("snoozed", title: "Snoozed (\(snoozed.count))", groups: ItemGroup.make(snoozed), mode: .snoozed)

        if entries.isEmpty {
            entries.append(.emptyState(hasAgents: !store.agents.isEmpty || !store.doneItems.isEmpty))
        }

        if !store.doneItems.isEmpty {
            entries.append(.archivedToggle(
                count: store.doneItems.count,
                topPadding: entries.isEmpty ? DS.Space.sm : DS.Space.sectionGap
            ))
            if showArchived {
                addSection(
                    "archived",
                    title: nil,
                    groups: ItemGroup.make(store.doneItems, sortKey: { $0.updatedAt }),
                    mode: .archived
                )
            }
        }
        return entries
    }

    // MARK: - Toast (top capsule, Liquid Glass)

    private var toastLayer: some View {
        ZStack {
            if let toast = store.toast {
                DSToastView(
                    toast: toast,
                    onAction: { store.performToastAction() },
                    onDismiss: { store.dismissToast() }
                )
                .id(toast.id)
                .transition(
                    reduceMotion
                        ? .opacity
                        : .asymmetric(insertion: .opacity.combined(with: .offset(y: -14)), removal: .opacity)
                )
            }
        }
        .padding(.horizontal, DS.Space.gutter)
        .padding(.top, DS.Space.xs)
        .animation(
            store.toast == nil ? DS.Motion.exit(reduceMotion) : DS.Motion.sheet(reduceMotion),
            value: store.toast?.id
        )
    }

    // MARK: - Unconfigured

    private var unconfiguredView: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Text("Connect to attn")
                .font(DS.Font.heading)
                .foregroundStyle(DS.Color.fg1)
            Text("Scan the pairing QR code from the attn web app, or enter your server URL.")
                .font(DS.Font.caption)
                .foregroundStyle(DS.Color.fg2)
                .fixedSize(horizontal: false, vertical: true)
            Button("Connect server") { showSettings = true }
                .buttonStyle(DSButtonStyle(variant: .primary))
                .padding(.top, DS.Space.sm)
        }
        .padding(.horizontal, DS.Space.gutter)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    // MARK: - Opening items

    private func handleTap(_ item: AttnItem) {
        if item.parsedURL != nil {
            openItemURL(item)
        } else {
            peekItem = item
        }
    }

    private func openItemURL(_ item: AttnItem) {
        guard let target = item.parsedURL else { return }
        store.markSeen(item)
        UIApplication.shared.open(target, options: [:]) { accepted in
            if !accepted {
                Task { @MainActor in
                    store.showNotice("No app on this iPhone opens \(target.scheme ?? "this"):// links.")
                }
            }
        }
    }
}

// MARK: - Flat list entries

private enum QueueEntry: Identifiable {
    case sectionLabel(id: String, title: String, topPadding: CGFloat)
    case groupLabel(id: String, title: String, topPadding: CGFloat)
    case spacer(id: String, height: CGFloat)
    case row(item: AttnItem, mode: RowMode)
    case emptyState(hasAgents: Bool)
    case archivedToggle(count: Int, topPadding: CGFloat)

    var id: String {
        switch self {
        case .sectionLabel(let id, _, _), .groupLabel(let id, _, _), .spacer(let id, _): id
        case .row(let item, _): item.id
        case .emptyState: "empty-state"
        case .archivedToggle: "archived-toggle"
        }
    }

    /// Labels carry their gap as top/bottom insets for clear proximity: section → 10pt → group → 4pt → row.
    var insets: EdgeInsets {
        switch self {
        case .sectionLabel(_, _, let top):
            EdgeInsets(top: top, leading: DS.Space.gutter, bottom: 10, trailing: DS.Space.gutter)
        case .groupLabel(_, _, let top):
            EdgeInsets(top: top, leading: DS.Space.gutter, bottom: 0, trailing: DS.Space.gutter)
        case .archivedToggle(_, let top):
            EdgeInsets(top: top, leading: DS.Space.gutter, bottom: DS.Space.sm, trailing: DS.Space.gutter)
        case .emptyState:
            EdgeInsets(top: DS.Space.sm, leading: DS.Space.gutter, bottom: DS.Space.sm, trailing: DS.Space.gutter)
        case .spacer:
            EdgeInsets()
        case .row:
            EdgeInsets(top: 0, leading: DS.Space.rowInset, bottom: 0, trailing: DS.Space.rowInset)
        }
    }
}
