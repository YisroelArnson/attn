import SwiftUI
import UIKit

private enum NavTab: String, CaseIterable, Identifiable {
    case questions
    case inbox
    case search

    var id: String { rawValue }

    var symbol: String {
        switch self {
        case .questions: "star"
        case .inbox: "tray"
        case .search: "magnifyingglass"
        }
    }

    var accessibilityLabel: String {
        switch self {
        case .questions: "Questions"
        case .inbox: "Needs your attention"
        case .search: "Search"
        }
    }
}

private struct ProjectStack: Identifiable {
    let id: String
    let label: String
    let count: Int
    let summary: String
    let isArchive: Bool
}

struct QueueView: View {
    @Environment(\.scenePhase) private var scenePhase

    @Bindable var store: AttnStore

    @Namespace private var navNamespace
    @FocusState private var bottomFocused: Bool

    @State private var activeTab: NavTab = .inbox
    @State private var showArchived = false
    @State private var projectFilter: String?
    @State private var searchQuery = ""
    @State private var quickNote = ""

    @State private var inspectedItem: AttnItem?
    @State private var unopenableSchemeNotice: String?
    @State private var showBots = false
    @State private var showSettings = false
    @State private var hapticCount = 0

    private var visibleItems: [AttnItem] {
        if activeTab == .search {
            let trimmed = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let all = store.items + store.doneItems
            guard !trimmed.isEmpty else { return store.items }
            return all.filter { item in
                [item.text, item.context, item.source, item.project]
                    .compactMap { $0?.lowercased() }
                    .contains { $0.contains(trimmed) }
            }
        }

        var base = showArchived ? store.doneItems : store.items
        if activeTab == .questions && !showArchived {
            base = base.filter { $0.kind == .question }
        }
        if let projectFilter {
            base = base.filter { ($0.project?.isEmpty == false ? $0.project! : "General") == projectFilter }
        }
        return base
    }

    private var dateLabels: [String?] {
        var lastDay = ""
        return visibleItems.map { item in
            let day = item.shortDayLabel
            if day != lastDay {
                lastDay = day
                return day
            }
            return nil
        }
    }

    private var projectStacks: [ProjectStack] {
        var grouped: [String: [AttnItem]] = [:]
        for item in store.items {
            let key = (item.project?.trimmingCharacters(in: .whitespacesAndNewlines)).flatMap { $0.isEmpty ? nil : $0 } ?? "General"
            grouped[key, default: []].append(item)
        }

        var stacks = grouped
            .sorted { lhs, rhs in
                if lhs.value.count != rhs.value.count { return lhs.value.count > rhs.value.count }
                return lhs.key < rhs.key
            }
            .map { key, list in
                var seen = Set<String>()
                let senders = list.compactMap { item -> String? in
                    let s = item.displaySender
                    guard seen.insert(s).inserted else { return nil }
                    return s
                }
                return ProjectStack(
                    id: key,
                    label: key,
                    count: list.count,
                    summary: senders.joined(separator: ", "),
                    isArchive: false
                )
            }

        if !store.doneItems.isEmpty {
            var seen = Set<String>()
            let senders = store.doneItems.prefix(8).compactMap { item -> String? in
                let s = item.displaySender
                guard seen.insert(s).inserted else { return nil }
                return s
            }
            stacks.append(
                ProjectStack(
                    id: "__archive__",
                    label: "Archived",
                    count: store.doneItems.count,
                    summary: senders.joined(separator: ", "),
                    isArchive: true
                )
            )
        }

        return stacks
    }

    private var sectionHeading: String {
        if activeTab == .search {
            let trimmed = searchQuery.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? "SEARCH QUEUE" : "RESULTS"
        }
        if showArchived { return "ARCHIVED" }
        if activeTab == .questions { return "QUESTIONS" }
        if let projectFilter { return projectFilter.uppercased() }
        return "NEEDS YOUR ATTENTION"
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            Color(.systemBackground).ignoresSafeArea()

            VStack(spacing: 0) {
                topBar

                if !store.isConfigured {
                    unconfiguredView
                } else if store.isLoading && store.items.isEmpty && store.doneItems.isEmpty {
                    ProgressView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    feedList
                }
            }

            if store.isConfigured {
                bottomComposerDock
            }
        }
        .overlay(alignment: .bottom) {
            if let undo = store.undoCandidate {
                undoBar(previousStatus: undo.previousStatus)
                    .padding(.bottom, 74)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.snappy(duration: 0.22), value: store.undoCandidate != nil)
        .sensoryFeedback(.impact(flexibility: .soft), trigger: hapticCount)
        .sheet(isPresented: $showBots) {
            AgentsView(store: store)
        }
        .sheet(isPresented: $showSettings) {
            SettingsView(store: store)
        }
        .sheet(item: $inspectedItem, onDismiss: {
            unopenableSchemeNotice = nil
        }) { item in
            NavigationStack {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        if let notice = unopenableSchemeNotice {
                            HStack(spacing: 10) {
                                Image(systemName: "laptopcomputer")
                                    .foregroundStyle(.orange)
                                Text(notice)
                                    .font(.footnote)
                                    .foregroundStyle(.secondary)
                                Spacer()
                                if let link = item.resolvedURLString {
                                    Button("Copy") {
                                        UIPasteboard.general.string = link
                                    }
                                    .font(.footnote.weight(.semibold))
                                }
                            }
                            .padding(12)
                            .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 12))
                            .padding(.horizontal, 16)
                            .padding(.top, 12)
                        }

                        ContextPeekView(item: item)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
                .background(Color(.secondarySystemBackground))
                .navigationTitle("Context")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Done") { inspectedItem = nil }
                    }
                }
            }
            .presentationDetents([.medium, .large])
        }
        .task(id: store.serverURL) {
            await store.refresh(force: true)
        }
        .task(id: "\(store.serverURL)|poll") {
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(4))
                if scenePhase == .active, store.isConfigured {
                    await store.refresh()
                }
            }
        }
        .onChange(of: scenePhase) { _, newPhase in
            if newPhase == .active {
                Task { await store.refresh() }
            }
        }
    }

    // MARK: - Top Minimal Icon Bar

    private var topBar: some View {
        HStack {
            // Left spacer to keep 3-icon switcher optically centered
            HStack(spacing: 8) {
                if projectFilter != nil || showArchived {
                    Button {
                        withAnimation(.snappy(duration: 0.18)) {
                            projectFilter = nil
                            showArchived = false
                            activeTab = .inbox
                        }
                    } label: {
                        Image(systemName: "chevron.left")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.secondary)
                            .frame(width: 32, height: 32)
                    }
                    .accessibilityLabel("Back to inbox")
                }
            }
            .frame(width: 72, alignment: .leading)

            Spacer()

            HStack(spacing: 4) {
                ForEach(NavTab.allCases) { tab in
                    Button {
                        withAnimation(.snappy(duration: 0.2)) {
                            activeTab = tab
                            showArchived = false
                            projectFilter = nil
                            if tab == .search {
                                bottomFocused = true
                            } else {
                                searchQuery = ""
                                bottomFocused = false
                            }
                        }
                    } label: {
                        Image(systemName: tab.symbol)
                            .font(.system(size: 15, weight: .regular))
                            .foregroundStyle(activeTab == tab ? .primary : .secondary)
                            .frame(width: 44, height: 34)
                            .background {
                                if activeTab == tab {
                                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                                        .fill(Color(.secondarySystemFill))
                                        .matchedGeometryEffect(id: "navPill", in: navNamespace)
                                }
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(tab.accessibilityLabel)
                }
            }

            Spacer()

            HStack(spacing: 8) {
                Button {
                    showBots = true
                } label: {
                    Image(systemName: "key")
                        .font(.system(size: 14, weight: .regular))
                        .foregroundStyle(.secondary)
                        .frame(width: 30, height: 30)
                }
                .disabled(!store.isConfigured)
                .accessibilityLabel("Bots and invites")

                Button {
                    showSettings = true
                } label: {
                    Text("a")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(.primary)
                        .frame(width: 28, height: 28)
                        .background(Color(.secondarySystemFill), in: Circle())
                }
                .accessibilityLabel("Settings")
            }
            .frame(width: 72, alignment: .trailing)
        }
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .padding(.bottom, 10)
    }

    // MARK: - Main Borderless Feed

    private var feedList: some View {
        List {
            if let error = store.errorMessage {
                HStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .font(.caption)
                        .foregroundStyle(.orange)
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
            }

            // Section 1: NEEDS YOUR ATTENTION
            Section {
                Text(sectionHeading)
                    .font(.system(size: 11, weight: .medium))
                    .tracking(1.1)
                    .foregroundStyle(.tertiary)
                    .padding(.leading, 16)
                    .padding(.top, 10)
                    .padding(.bottom, 2)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
                    .listRowBackground(Color.clear)

                if visibleItems.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(activeTab == .questions ? "No open questions" : showArchived ? "Nothing archived yet" : "All clear")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.primary)
                        Text("Updates and questions from your agents appear here.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.leading, 16)
                    .padding(.vertical, 16)
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                } else {
                    ForEach(Array(visibleItems.enumerated()), id: \.element.id) { index, item in
                        ItemRowView(
                            item: item,
                            dateLabel: dateLabels[index],
                            onTap: { handleTap(item) },
                            onOpenLink: { openItemURL(item) },
                            onToggleDone: {
                                hapticCount += 1
                                store.toggleStatus(item)
                            },
                            onDelete: {
                                hapticCount += 1
                                store.delete(item)
                            }
                        )
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 2, leading: 16, bottom: 2, trailing: 18))
                        .listRowBackground(Color.clear)
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            Button {
                                hapticCount += 1
                                store.toggleStatus(item)
                            } label: {
                                Label(
                                    item.status == .open ? "Archive" : "Restore",
                                    systemImage: item.status == .open ? "archivebox" : "arrow.uturn.backward"
                                )
                            }
                            .tint(item.status == .open ? Color(red: 0.482, green: 0.514, blue: 0.922) : .blue)
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                            Button {
                                hapticCount += 1
                                store.toggleStatus(item)
                            } label: {
                                Label(
                                    item.status == .open ? "Archive" : "Restore",
                                    systemImage: item.status == .open ? "archivebox" : "arrow.uturn.backward"
                                )
                            }
                            .tint(item.status == .open ? Color(red: 0.482, green: 0.514, blue: 0.922) : .blue)
                        }
                    }
                }
            }

            // Section 2: STACKS
            if activeTab == .inbox && !showArchived && projectFilter == nil && !projectStacks.isEmpty {
                Section {
                    Text("STACKS")
                        .font(.system(size: 11, weight: .medium))
                        .tracking(1.1)
                        .foregroundStyle(.tertiary)
                        .padding(.leading, 16)
                        .padding(.top, 26)
                        .padding(.bottom, 2)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 0, trailing: 16))
                        .listRowBackground(Color.clear)

                    ForEach(projectStacks) { stack in
                        Button {
                            withAnimation(.snappy(duration: 0.18)) {
                                if stack.isArchive {
                                    showArchived = true
                                    projectFilter = nil
                                } else {
                                    showArchived = false
                                    projectFilter = stack.label
                                }
                            }
                        } label: {
                            HStack(alignment: .firstTextBaseline, spacing: 10) {
                                Image(systemName: "tray")
                                    .font(.system(size: 12))
                                    .foregroundStyle(.quaternary)
                                    .frame(width: 16)

                                Text(stack.label)
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(.primary)
                                    .lineLimit(1)

                                Text("\(stack.count)")
                                    .font(.footnote.monospacedDigit())
                                    .foregroundStyle(.tertiary)

                                Text(stack.summary)
                                    .font(.footnote)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                                    .truncationMode(.tail)

                                Spacer(minLength: 0)
                            }
                            .padding(.vertical, 7)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 1, leading: 16, bottom: 1, trailing: 18))
                        .listRowBackground(Color.clear)
                    }
                }
            }

            // Extra scroll clearance above bottom composer dock
            Color.clear
                .frame(height: 88)
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.interactively)
        .refreshable {
            await store.refresh(force: true)
        }
    }

    // MARK: - Subtle Bottom Dissolve + Quick Composer / Search Bar

    private var bottomComposerDock: some View {
        VStack(spacing: 0) {
            LinearGradient(
                colors: [
                    Color(.systemBackground).opacity(0),
                    Color(.systemBackground).opacity(0.92),
                    Color(.systemBackground),
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .frame(height: 36)
            .allowsHitTesting(false)

            HStack(spacing: 10) {
                TextField(
                    activeTab == .search ? "Search agents, projects, or updates…" : "Add a note to your queue…",
                    text: activeTab == .search ? $searchQuery : $quickNote
                )
                .font(.subheadline)
                .focused($bottomFocused)
                .submitLabel(activeTab == .search ? .search : .send)
                .onSubmit {
                    if activeTab != .search {
                        submitQuickNote()
                    }
                }

                if activeTab == .search {
                    if !searchQuery.isEmpty {
                        Button {
                            searchQuery = ""
                        } label: {
                            Image(systemName: "xmark")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(.secondary)
                                .frame(width: 28, height: 28)
                                .background(Color(.secondarySystemFill), in: Circle())
                        }
                    }
                } else {
                    let ready = !quickNote.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                    Button {
                        submitQuickNote()
                    } label: {
                        Image(systemName: "arrow.up")
                            .font(.system(size: 12, weight: .bold))
                            .foregroundStyle(ready ? Color(.systemBackground) : Color.secondary.opacity(0.5))
                            .frame(width: 28, height: 28)
                            .background(ready ? Color.primary : Color(.secondarySystemFill), in: Circle())
                    }
                    .disabled(!ready)
                }
            }
            .padding(.horizontal, 18)
            .padding(.top, 4)
            .padding(.bottom, 12)
            .background(Color(.systemBackground))
        }
    }

    private var unconfiguredView: some View {
        ContentUnavailableView {
            Label("Connect to attn", systemImage: "tray")
        } description: {
            Text("Scan the pairing QR code from the attn web app or enter your server URL.")
        } actions: {
            Button("Connect Server") {
                showSettings = true
            }
            .buttonStyle(.borderedProminent)
        }
    }

    private func undoBar(previousStatus: AttnStatus) -> some View {
        HStack(spacing: 14) {
            Text(previousStatus == .open ? "Archived" : "Restored")
                .font(.subheadline.weight(.medium))
            Button("Undo") {
                hapticCount += 1
                store.undoLastToggle()
            }
            .font(.subheadline.weight(.semibold))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 10)
        .background(.regularMaterial, in: Capsule())
        .shadow(color: .black.opacity(0.12), radius: 12, y: 4)
    }

    private func submitQuickNote() {
        let text = quickNote.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        quickNote = ""
        hapticCount += 1
        Task { await store.addQuickNote(text) }
    }

    private func handleTap(_ item: AttnItem) {
        if let url = item.parsedURL {
            openItemURL(item, url: url)
        } else {
            store.markSeen(item)
            unopenableSchemeNotice = nil
            inspectedItem = item
        }
    }

    private func openItemURL(_ item: AttnItem, url: URL? = nil) {
        guard let target = url ?? item.parsedURL else { return }
        store.markSeen(item)
        UIApplication.shared.open(target, options: [:]) { accepted in
            if !accepted {
                Task { @MainActor in
                    let scheme = target.scheme ?? "link"
                    self.unopenableSchemeNotice = "No app on this iPhone handles \(scheme):// links."
                    self.inspectedItem = item
                }
            }
        }
    }
}
