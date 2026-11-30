import SwiftUI
import UIKit

struct QueueView: View {
    @Environment(\.scenePhase) private var scenePhase

    @Bindable var store: AttnStore

    @State private var showArchived = false
    @State private var inspectedItem: AttnItem?
    @State private var unopenableSchemeNotice: String?
    @State private var showAgents = false
    @State private var showSettings = false
    @State private var hapticCount = 0

    private var activeQueue: [AttnItem] {
        store.items.filter { !$0.isCurrentlySnoozed }
    }

    private var snoozedQueue: [AttnItem] {
        store.items
            .filter { $0.isCurrentlySnoozed }
            .sorted { ($0.snoozedUntil ?? 0) < ($1.snoozedUntil ?? 0) }
    }

    private var primaryList: [AttnItem] {
        showArchived ? store.doneItems : activeQueue
    }

    private var dateLabels: [String?] {
        var lastDay = ""
        return primaryList.map { item in
            let day = item.shortDayLabel
            if day != lastDay {
                lastDay = day
                return day
            }
            return nil
        }
    }

    var body: some View {
        NavigationStack {
            Group {
                if !store.isConfigured {
                    unconfiguredView
                } else if store.isLoading && store.items.isEmpty && store.doneItems.isEmpty {
                    ProgressView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    feedList
                }
            }
            .background(Color(.systemBackground).ignoresSafeArea())
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        showArchived = false
                    } label: {
                        Text("attn")
                            .font(.headline.weight(.semibold))
                            .foregroundStyle(.primary)
                    }
                    .buttonStyle(.plain)
                }

                ToolbarItemGroup(placement: .topBarTrailing) {
                    if store.isConfigured {
                        Button("Agents") {
                            showAgents = true
                        }
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                    }

                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .accessibilityLabel("Settings")
                }
            }
            .overlay(alignment: .bottom) {
                if let undo = store.undoCandidate {
                    undoBar(label: undo.label)
                        .padding(.bottom, 16)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .animation(.snappy(duration: 0.22), value: store.undoCandidate != nil)
            .sensoryFeedback(.impact(flexibility: .soft), trigger: hapticCount)
            .sheet(isPresented: $showAgents) {
                AgentsView(store: store)
            }
            .sheet(isPresented: $showSettings) {
                SettingsView(store: store)
            }
            .sheet(item: $inspectedItem, onDismiss: {
                unopenableSchemeNotice = nil
            }) { item in
                ContextPeekView(
                    item: item,
                    notice: unopenableSchemeNotice,
                    onOpenSession: {
                        inspectedItem = nil
                        openItemURL(item)
                    },
                    onSnooze: { minutes in
                        hapticCount += 1
                        store.snooze(item, minutes: minutes)
                        inspectedItem = nil
                    },
                    onToggleDone: {
                        hapticCount += 1
                        store.toggleStatus(item)
                        inspectedItem = nil
                    },
                    onDelete: {
                        hapticCount += 1
                        store.delete(item)
                        inspectedItem = nil
                    }
                )
                .presentationDetents([.fraction(0.72), .large])
                .presentationDragIndicator(.visible)
                .presentationCornerRadius(24)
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
    }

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
                .listRowInsets(EdgeInsets(top: 6, leading: 20, bottom: 6, trailing: 20))
                .listRowBackground(Color.clear)
            }

            // Primary Queue / Archived Section
            Section {
                Text(showArchived ? "ARCHIVED (\(store.doneItems.count))" : "NEEDS YOUR ATTENTION")
                    .font(.system(size: 11, weight: .medium))
                    .tracking(1.1)
                    .foregroundStyle(.tertiary)
                    .padding(.leading, 18)
                    .padding(.top, 14)
                    .padding(.bottom, 4)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
                    .listRowBackground(Color.clear)

                if primaryList.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(showArchived ? "Nothing archived" : "Queue is clear")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(.primary)
                        Text(showArchived ? "Items you settle appear here." : "Updates and questions from your agents appear here.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                    .padding(.leading, 18)
                    .padding(.vertical, 20)
                    .listRowSeparator(.hidden)
                    .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
                    .listRowBackground(Color.clear)
                } else {
                    ForEach(Array(primaryList.enumerated()), id: \.element.id) { index, item in
                        ItemRowView(
                            item: item,
                            dateLabel: dateLabels[index],
                            snoozeLabel: nil,
                            onTap: { handleTap(item) },
                            onLongPress: {
                                store.markSeen(item)
                                unopenableSchemeNotice = nil
                                inspectedItem = item
                            }
                        )
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 2, leading: 16, bottom: 2, trailing: 20))
                        .listRowBackground(Color.clear)
                        // Swipe RIGHT -> Archive / Settle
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
                        // Swipe LEFT -> Snooze (10m / 1h / 24h)
                        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                            if item.status == .open {
                                Button {
                                    hapticCount += 1
                                    store.snooze(item, minutes: 60 * 24)
                                } label: {
                                    Text("24h")
                                }
                                .tint(Color(.systemGray3))

                                Button {
                                    hapticCount += 1
                                    store.snooze(item, minutes: 60)
                                } label: {
                                    Text("1h")
                                }
                                .tint(Color(.systemGray2))

                                Button {
                                    hapticCount += 1
                                    store.snooze(item, minutes: 10)
                                } label: {
                                    Text("10m")
                                }
                                .tint(Color(.systemGray))
                            }
                        }
                    }
                }
            }

            // Quiet Snoozed Section (only when snoozed items exist)
            if !showArchived && !snoozedQueue.isEmpty {
                Section {
                    Text("SNOOZED (\(snoozedQueue.count))")
                        .font(.system(size: 11, weight: .medium))
                        .tracking(1.1)
                        .foregroundStyle(.tertiary)
                        .padding(.leading, 18)
                        .padding(.top, 28)
                        .padding(.bottom, 4)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 0, trailing: 20))
                        .listRowBackground(Color.clear)

                    ForEach(snoozedQueue) { item in
                        ItemRowView(
                            item: item,
                            dateLabel: nil,
                            snoozeLabel: item.snoozeRemainingLabel,
                            onTap: { handleTap(item) },
                            onLongPress: {
                                unopenableSchemeNotice = nil
                                inspectedItem = item
                            }
                        )
                        .opacity(0.68)
                        .listRowSeparator(.hidden)
                        .listRowInsets(EdgeInsets(top: 2, leading: 16, bottom: 2, trailing: 20))
                        .listRowBackground(Color.clear)
                        .swipeActions(edge: .leading, allowsFullSwipe: true) {
                            Button {
                                hapticCount += 1
                                store.snooze(item, minutes: nil)
                            } label: {
                                Label("Wake", systemImage: "bell")
                            }
                            .tint(.blue)
                        }
                        .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                            Button {
                                hapticCount += 1
                                store.toggleStatus(item)
                            } label: {
                                Label("Archive", systemImage: "archivebox")
                            }
                            .tint(Color(red: 0.482, green: 0.514, blue: 0.922))
                        }
                    }
                }
            }

            // Quiet footer toggle for Archived
            Button {
                withAnimation(.snappy(duration: 0.18)) {
                    showArchived.toggle()
                }
            } label: {
                Text(
                    showArchived
                        ? "← Back to Queue"
                        : "View Archived\(store.doneItems.isEmpty ? "" : " (\(store.doneItems.count))")"
                )
                .font(.footnote)
                .foregroundStyle(.tertiary)
                .padding(.leading, 18)
                .padding(.vertical, 22)
            }
            .buttonStyle(.plain)
            .listRowSeparator(.hidden)
            .listRowInsets(EdgeInsets(top: 0, leading: 20, bottom: 20, trailing: 20))
            .listRowBackground(Color.clear)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .refreshable {
            await store.refresh(force: true)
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
            .tint(.primary)
        }
    }

    private func undoBar(label: String) -> some View {
        HStack(spacing: 14) {
            Text(label)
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
