import SwiftUI
import UIKit

struct QueueView: View {
    @Environment(\.scenePhase) private var scenePhase

    @Bindable var store: AttnStore

    @State private var inspectedItem: AttnItem?
    @State private var unopenableSchemeNotice: String?
    @State private var showBots = false
    @State private var showSettings = false
    @State private var hapticCount = 0

    var body: some View {
        NavigationStack {
            Group {
                if !store.isConfigured {
                    unconfiguredView
                } else if store.isLoading && store.items.isEmpty {
                    ProgressView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if store.items.isEmpty {
                    emptyView
                } else {
                    listView
                }
            }
            .navigationTitle("attn")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Picker("Queue", selection: $store.selectedStatus) {
                        ForEach(AttnStatus.allCases, id: \.self) { status in
                            Text(status.label).tag(status)
                        }
                    }
                    .pickerStyle(.segmented)
                    .frame(width: 156)
                }

                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        showBots = true
                    } label: {
                        Image(systemName: "person.badge.key")
                    }
                    .accessibilityLabel("Bots and Invites")
                    .disabled(!store.isConfigured)
                }

                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showSettings = true
                    } label: {
                        Image(systemName: "gearshape")
                    }
                    .accessibilityLabel("Settings")
                }
            }
            .overlay(alignment: .bottom) {
                if let undo = store.undoCandidate {
                    undoBar(previousStatus: undo.previousStatus)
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
            .task(id: "\(store.serverURL)|\(store.selectedStatus.rawValue)") {
                await store.refresh(force: true)
            }
            .task(id: "\(store.serverURL)|\(store.selectedStatus.rawValue)|poll") {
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

    private var listView: some View {
        List {
            if let error = store.errorMessage {
                Section {
                    HStack {
                        Image(systemName: "exclamationmark.triangle.fill")
                            .foregroundStyle(.orange)
                        Text(error)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }
            }

            ForEach(store.items) { item in
                ItemRowView(
                    item: item,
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
                .swipeActions(edge: .leading, allowsFullSwipe: true) {
                    Button {
                        hapticCount += 1
                        store.toggleStatus(item)
                    } label: {
                        Label(
                            item.status == .open ? "Done" : "Reopen",
                            systemImage: item.status == .open ? "checkmark" : "arrow.uturn.backward"
                        )
                    }
                    .tint(item.status == .open ? .green : .blue)
                }
                .swipeActions(edge: .trailing, allowsFullSwipe: true) {
                    Button {
                        hapticCount += 1
                        store.toggleStatus(item)
                    } label: {
                        Label(
                            item.status == .open ? "Done" : "Reopen",
                            systemImage: item.status == .open ? "checkmark" : "arrow.uturn.backward"
                        )
                    }
                    .tint(item.status == .open ? .green : .blue)
                }
            }
        }
        .listStyle(.plain)
        .refreshable {
            await store.refresh(force: true)
        }
    }

    private var emptyView: some View {
        ContentUnavailableView {
            Label(
                store.selectedStatus == .open ? "Queue is Clear" : "No Done Items",
                systemImage: store.selectedStatus == .open ? "checkmark.circle" : "tray"
            )
        } description: {
            Text(
                store.selectedStatus == .open
                    ? "Agent updates and questions will appear here. Long-press any item to peek at full context."
                    : "Items you swipe done appear here."
            )
        } actions: {
            Button("Refresh") {
                Task { await store.refresh(force: true) }
            }
            .buttonStyle(.bordered)
        }
    }

    private var unconfiguredView: some View {
        ContentUnavailableView {
            Label("Connect to attn", systemImage: "antenna.radiowaves.left.and.right")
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
            Text(previousStatus == .open ? "Marked done" : "Reopened")
                .font(.subheadline.weight(.medium))
            Button("Undo") {
                hapticCount += 1
                store.undoLastToggle()
            }
            .font(.subheadline.weight(.semibold))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 11)
        .background(.regularMaterial, in: Capsule())
        .shadow(color: .black.opacity(0.14), radius: 12, y: 4)
        .padding(.bottom, 16)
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
