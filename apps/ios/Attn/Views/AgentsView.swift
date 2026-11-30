import SwiftUI
import UIKit

struct AgentsView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AttnStore

    @State private var name = ""
    @State private var role: AgentRole = .readOwn
    @State private var project = ""
    @State private var isCreating = false
    @State private var createdInvite: CreatedInviteResponse?
    @State private var copiedLabel: String?
    @State private var formError: String?

    var body: some View {
        NavigationStack {
            Form {
                if let formError {
                    Section {
                        Text(formError)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }

                Section {
                    TextField("Bot name (e.g. grokbot, claude-mac)", text: $name)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    Picker("Permission", selection: $role) {
                        ForEach(AgentRole.allCases) { r in
                            Text(r.label).tag(r)
                        }
                    }

                    TextField("Default project (optional)", text: $project)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    Button {
                        Task { await submitInvite() }
                    } label: {
                        HStack {
                            Spacer()
                            if isCreating {
                                ProgressView()
                            } else {
                                Label("Create One-Time Invite Link", systemImage: "link.badge.plus")
                                    .fontWeight(.semibold)
                            }
                            Spacer()
                        }
                    }
                    .disabled(isCreating || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                } header: {
                    Text("New Bot Invite")
                } footer: {
                    Text(role.hint)
                }

                if let created = createdInvite {
                    Section {
                        Text(created.claimUrl)
                            .font(.caption.monospaced())
                            .foregroundStyle(.secondary)
                            .textSelection(.enabled)

                        Button {
                            copy(created.botPrompt, label: "bot")
                        } label: {
                            Label(
                                copiedLabel == "bot" ? "Copied Bot Prompt!" : "Copy Bot Prompt (Grokbot / Web)",
                                systemImage: copiedLabel == "bot" ? "checkmark.circle.fill" : "doc.on.doc"
                            )
                        }

                        Button {
                            copy(created.localAgentPrompt, label: "local")
                        } label: {
                            Label(
                                copiedLabel == "local" ? "Copied Local Setup Prompt!" : "Copy Local Agent Prompt (Claude / Codex)",
                                systemImage: copiedLabel == "local" ? "checkmark.circle.fill" : "terminal"
                            )
                        }

                        ShareLink(item: created.botPrompt) {
                            Label("Share Invite Prompt…", systemImage: "square.and.arrow.up")
                        }
                    } header: {
                        Text("Ready for \(created.invite.name) (Single-Use · 15m)")
                    }
                }

                if !store.invites.isEmpty {
                    Section("Pending Invites") {
                        ForEach(store.invites) { inv in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(inv.name)
                                        .font(.body.weight(.medium))
                                    Text("\(inv.role.label) · expires in \(inv.minutesRemaining)m")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Button("Cancel", role: .destructive) {
                                    Task { await store.cancelInvite(inv) }
                                }
                                .font(.caption.weight(.semibold))
                                .buttonStyle(.borderless)
                            }
                        }
                    }
                }

                Section("Connected Bots (\(store.agents.count))") {
                    if store.agents.isEmpty {
                        Text("No bots connected yet.")
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(store.agents) { agent in
                            VStack(alignment: .leading, spacing: 8) {
                                HStack {
                                    Text(agent.name)
                                        .font(.body.weight(.semibold))
                                        .strikethrough(agent.isRevoked)
                                        .foregroundStyle(agent.isRevoked ? .secondary : .primary)

                                    Spacer()

                                    Text(agent.isRevoked ? "Revoked" : "Active")
                                        .font(.caption2.weight(.semibold))
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(
                                            (agent.isRevoked ? Color.red : Color.green).opacity(0.15),
                                            in: Capsule()
                                        )
                                        .foregroundStyle(agent.isRevoked ? .red : .green)
                                }

                                Text("\(agent.tokenPrefix)… · \(agent.lastActiveLabel)")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(.secondary)

                                HStack(spacing: 12) {
                                    Menu {
                                        ForEach(AgentRole.allCases) { r in
                                            Button {
                                                Task { await store.updateAgent(agent, role: r) }
                                            } label: {
                                                if agent.role == r {
                                                    Label(r.label, systemImage: "checkmark")
                                                } else {
                                                    Text(r.label)
                                                }
                                            }
                                        }
                                    } label: {
                                        Label(agent.role.label, systemImage: "slider.horizontal.3")
                                            .font(.caption.weight(.medium))
                                    }
                                    .disabled(agent.isRevoked)

                                    Spacer()

                                    Button(agent.isRevoked ? "Restore" : "Revoke") {
                                        Task { await store.updateAgent(agent, revoked: !agent.isRevoked) }
                                    }
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(agent.isRevoked ? Color.accentColor : Color.orange)
                                    .buttonStyle(.borderless)

                                    Button(role: .destructive) {
                                        Task { await store.deleteAgent(agent) }
                                    } label: {
                                        Image(systemName: "trash")
                                            .font(.caption)
                                    }
                                    .buttonStyle(.borderless)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
            .navigationTitle("Bots & Invites")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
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

    private func submitInvite() async {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }
        isCreating = true
        formError = nil
        defer { isCreating = false }

        do {
            createdInvite = try await store.createInvite(name: trimmed, role: role, project: project)
            name = ""
            project = ""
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
