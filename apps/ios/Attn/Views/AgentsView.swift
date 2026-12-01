import SwiftUI
import UIKit

struct AgentsView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AttnStore

    @State private var isCreating = false
    @State private var createdInvite: CreatedInviteResponse?
    @State private var copiedLabel: String?
    @State private var formError: String?
    @State private var renamingAgent: AttnAgent?
    @State private var renameDraft = ""

    var body: some View {
        NavigationStack {
            List {
                Group {
                    if let error = formError ?? store.agentsError {
                        Section {
                            Text(error)
                                .font(DS.Font.caption)
                                .foregroundStyle(DS.Color.danger)
                        }
                    }

                    // 1. One-tap agent onboarding (replaces itself in place once invite is ready)
                    Section {
                        if let created = createdInvite {
                            VStack(alignment: .leading, spacing: DS.Space.md) {
                                VStack(alignment: .leading, spacing: DS.Space.xxs) {
                                    Text("Setup prompt copied")
                                        .font(DS.Font.heading)
                                        .foregroundStyle(DS.Color.fg1)
                                    Text("Single use · expires in 15 min · paste into any agent")
                                        .font(DS.Font.caption)
                                        .foregroundStyle(DS.Color.fg2)
                                }

                                Text(created.claimUrl)
                                    .font(DS.Font.mono)
                                    .foregroundStyle(DS.Color.fg2)
                                    .lineLimit(2)
                                    .textSelection(.enabled)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(DS.Space.md)
                                    .background(DS.Color.raised, in: DS.Radius.shape(DS.Radius.sm))

                                HStack(spacing: DS.Space.sm) {
                                    Button {
                                        copy(created.prompt, label: "prompt")
                                    } label: {
                                        Label(
                                            copiedLabel == "prompt" ? "Copied" : "Copy prompt",
                                            systemImage: copiedLabel == "prompt" ? "checkmark" : "doc.on.doc"
                                        )
                                    }
                                    .buttonStyle(DSButtonStyle(variant: .primary))

                                    ShareLink(item: created.prompt) {
                                        Image(systemName: "square.and.arrow.up")
                                            .font(DS.Font.icon)
                                            .foregroundStyle(DS.Color.fg2)
                                            .frame(width: 36, height: 36)
                                            .background(DS.Color.control, in: DS.Radius.shape(DS.Radius.sm))
                                    }
                                    .buttonStyle(.plain)
                                    .accessibilityLabel("Share setup prompt")

                                    Spacer(minLength: 0)

                                    Button("Done") {
                                        createdInvite = nil
                                    }
                                    .font(DS.Font.control)
                                    .foregroundStyle(DS.Color.fg2)
                                    .buttonStyle(.plain)
                                }
                            }
                            .padding(.vertical, DS.Space.xs)
                        } else {
                            VStack(alignment: .leading, spacing: DS.Space.md) {
                                Text("Single-use invite with Standard access. Paste into any agent — it names itself.")
                                    .font(DS.Font.caption)
                                    .foregroundStyle(DS.Color.fg2)
                                    .fixedSize(horizontal: false, vertical: true)

                                Button {
                                    Task { await createAndCopyInvite() }
                                } label: {
                                    ZStack {
                                        Label(
                                            copiedLabel == "fresh" ? "Copied setup prompt" : "Copy setup prompt",
                                            systemImage: copiedLabel == "fresh" ? "checkmark" : "doc.on.doc"
                                        )
                                        .opacity(isCreating ? 0 : 1)
                                        if isCreating {
                                            ProgressView()
                                                .controlSize(.mini)
                                                .tint(DS.Color.onAccent)
                                        }
                                    }
                                }
                                .buttonStyle(DSButtonStyle(variant: .primary, fullWidth: true))
                                .disabled(isCreating)
                            }
                            .padding(.vertical, DS.Space.xs)
                        }
                    } header: {
                        Text(createdInvite == nil ? "Connect an agent" : "Invite ready").dsLabel()
                    }

                    // 2. Pending Invites
                    if !store.invites.isEmpty {
                        Section {
                            ForEach(store.invites) { inv in
                                HStack(spacing: DS.Space.md) {
                                    VStack(alignment: .leading, spacing: DS.Space.xxs) {
                                        Text(inv.name.isEmpty ? "Pending agent" : inv.name)
                                            .font(DS.Font.bodyStrong)
                                            .foregroundStyle(DS.Color.fg1)
                                        Text("\(inv.role.simpleLabel) · \(inv.minutesRemaining)m left")
                                            .font(DS.Font.caption)
                                            .foregroundStyle(DS.Color.fg3)
                                    }
                                    Spacer()
                                    DSDestructiveButton(title: "Cancel", confirmTitle: "Confirm?") {
                                        Task { await store.cancelInvite(inv) }
                                    }
                                    .buttonStyle(.borderless)
                                }
                            }
                        } header: {
                            Text("Pending invites (\(store.invites.count))").dsLabel()
                        }
                    }

                    // 3. Connected Agents
                    Section {
                        if store.agents.isEmpty {
                            Text("No agents connected yet.")
                                .font(DS.Font.body)
                                .foregroundStyle(DS.Color.fg2)
                        } else {
                            ForEach(store.agents) { agent in
                                VStack(alignment: .leading, spacing: DS.Space.sm) {
                                    HStack(alignment: .center, spacing: DS.Space.sm) {
                                        Button {
                                            renamingAgent = agent
                                            renameDraft = agent.name
                                        } label: {
                                            HStack(spacing: DS.Space.xs) {
                                                Text(agent.name)
                                                    .font(DS.Font.bodyStrong)
                                                    .foregroundStyle(DS.Color.fg1)
                                                    .lineLimit(1)
                                                Image(systemName: "pencil")
                                                    .font(DS.Font.label)
                                                    .foregroundStyle(DS.Color.fg3)
                                            }
                                        }
                                        .buttonStyle(.plain)
                                        .opacity(agent.isRevoked ? 0.5 : 1)

                                        Spacer(minLength: DS.Space.sm)

                                        Menu {
                                            ForEach(AgentRole.simpleChoices) { r in
                                                Button {
                                                    Task { await store.updateAgent(agent, role: r) }
                                                } label: {
                                                    if agent.role.simpleAccess == r {
                                                        Label("\(r.simpleLabel) — \(r.simpleHint)", systemImage: "checkmark")
                                                    } else {
                                                        Text("\(r.simpleLabel) — \(r.simpleHint)")
                                                    }
                                                }
                                            }
                                        } label: {
                                            HStack(spacing: DS.Space.xs) {
                                                Text(agent.role.simpleLabel)
                                                Image(systemName: "chevron.up.chevron.down")
                                                    .font(DS.Font.label)
                                            }
                                            .font(DS.Font.control)
                                            .foregroundStyle(agent.isRevoked ? DS.Color.fg3 : DS.Color.fg1)
                                            .padding(.horizontal, DS.Space.sm)
                                            .padding(.vertical, 5)
                                            .background(DS.Color.control, in: DS.Radius.shape(DS.Radius.xs))
                                        }
                                        .disabled(agent.isRevoked)
                                    }

                                    HStack(alignment: .center, spacing: DS.Space.md) {
                                        HStack(spacing: DS.Space.xs) {
                                            Text(agent.isRevoked ? "Revoked" : agent.lastActiveLabel)
                                                .font(DS.Font.caption)
                                                .foregroundStyle(DS.Color.fg3)
                                            Text("·")
                                                .font(DS.Font.caption)
                                                .foregroundStyle(DS.Color.fg3.opacity(0.6))
                                            Text("\(agent.tokenPrefix)…")
                                                .font(DS.Font.mono)
                                                .foregroundStyle(DS.Color.fg3)
                                        }
                                        .lineLimit(1)
                                        .opacity(agent.isRevoked ? 0.5 : 1)

                                        Spacer(minLength: DS.Space.xs)

                                        Button(agent.isRevoked ? "Restore" : "Revoke") {
                                            Task { await store.updateAgent(agent, revoked: !agent.isRevoked) }
                                        }
                                        .font(DS.Font.control)
                                        .foregroundStyle(DS.Color.fg2)
                                        .buttonStyle(.borderless)

                                        DSDestructiveButton(title: "Remove", confirmTitle: "Confirm?") {
                                            Task { await store.deleteAgent(agent) }
                                        }
                                        .buttonStyle(.borderless)
                                    }
                                }
                                .padding(.vertical, DS.Space.xs)
                            }
                        }
                    } header: {
                        Text("Connected agents (\(store.agents.count))").dsLabel()
                    }
                }
                .listRowBackground(DS.Color.container)
                .listRowSeparatorTint(DS.Color.borderSubtle)
            }
            .listStyle(.insetGrouped)
            .listSectionSpacing(DS.Space.sectionGap)
            .scrollContentBackground(.hidden)
            .background(DS.Color.canvas.ignoresSafeArea())
            .tint(DS.Color.fg1)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(DS.Color.canvas, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("Agents")
                        .font(DS.Font.title)
                        .tracking(DS.Tracking.title)
                        .foregroundStyle(DS.Color.fg1)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .font(DS.Font.bodyStrong)
                        .foregroundStyle(DS.Color.fg1)
                }
            }
            .alert("Rename agent", isPresented: Binding(
                get: { renamingAgent != nil },
                set: { if !$0 { renamingAgent = nil } }
            )) {
                TextField("Agent name", text: $renameDraft)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Button("Save") {
                    if let target = renamingAgent {
                        let nextName = renameDraft.trimmingCharacters(in: .whitespacesAndNewlines)
                        if !nextName.isEmpty && nextName != target.name {
                            Task { await store.updateAgent(target, name: nextName) }
                        }
                    }
                    renamingAgent = nil
                }
                Button("Cancel", role: .cancel) {
                    renamingAgent = nil
                }
            }
            .refreshable {
                await store.refreshAgentsAndInvites()
            }
            .task {
                await store.refreshAgentsAndInvites()
            }
        }
    }

    private func createAndCopyInvite() async {
        isCreating = true
        formError = nil
        defer { isCreating = false }

        do {
            let created = try await store.createInvite()
            createdInvite = created
            copy(created.prompt, label: "fresh")
        } catch {
            formError = error.localizedDescription
        }
    }

    private func copy(_ value: String, label: String) {
        UIPasteboard.general.string = value
        copiedLabel = label
        Task {
            try? await Task.sleep(for: .seconds(1.8))
            if copiedLabel == label {
                copiedLabel = nil
            }
        }
    }
}
