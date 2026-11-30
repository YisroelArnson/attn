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
            List {
                if let formError {
                    Section {
                        Text(formError)
                            .font(.footnote)
                            .foregroundStyle(.red)
                    }
                }

                // 1. Add an Agent
                Section {
                    TextField("Name (e.g. grokbot, claude-mac)", text: $name)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    TextField("Default project (optional)", text: $project)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                } header: {
                    Text("Add an Agent")
                }

                // 2. Permission Level (clear selectable rows with plain-English hints)
                Section {
                    ForEach(AgentRole.allCases) { option in
                        Button {
                            role = option
                        } label: {
                            HStack(alignment: .center, spacing: 12) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(option.label)
                                        .font(.subheadline.weight(.medium))
                                        .foregroundStyle(.primary)
                                    Text(option.hint)
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                if role == option {
                                    Image(systemName: "checkmark")
                                        .font(.subheadline.weight(.semibold))
                                        .foregroundStyle(.primary)
                                }
                            }
                            .padding(.vertical, 2)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }

                    Button {
                        Task { await submitInvite() }
                    } label: {
                        HStack {
                            Spacer()
                            if isCreating {
                                ProgressView()
                            } else {
                                Text("Create One-Time Invite Link")
                                    .font(.subheadline.weight(.semibold))
                            }
                            Spacer()
                        }
                        .padding(.vertical, 4)
                    }
                    .disabled(isCreating || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                } header: {
                    Text("Permission Level")
                }

                // 3. Ready Invite Card
                if let created = createdInvite {
                    Section {
                        VStack(alignment: .leading, spacing: 6) {
                            Text("Single-use · expires in 15m")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                            Text(created.claimUrl)
                                .font(.caption.monospaced())
                                .foregroundStyle(.secondary)
                                .textSelection(.enabled)
                        }
                        .padding(.vertical, 4)

                        Button {
                            copy(created.botPrompt, label: "bot")
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(copiedLabel == "bot" ? "Copied Bot Prompt" : "Copy Bot Prompt")
                                        .font(.subheadline.weight(.medium))
                                    Text("For Grokbot, Claude Web, or remote bots")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: copiedLabel == "bot" ? "checkmark" : "doc.on.doc")
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .foregroundStyle(.primary)

                        Button {
                            copy(created.localAgentPrompt, label: "local")
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(copiedLabel == "local" ? "Copied Local Setup Prompt" : "Copy Local Setup Prompt")
                                        .font(.subheadline.weight(.medium))
                                    Text("For Claude Code, Codex, Gemini, or Cursor")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Image(systemName: copiedLabel == "local" ? "checkmark" : "terminal")
                                    .foregroundStyle(.secondary)
                            }
                        }
                        .foregroundStyle(.primary)

                        ShareLink(item: created.botPrompt) {
                            Label("Share Invite Prompt…", systemImage: "square.and.arrow.up")
                                .font(.subheadline)
                        }
                    } header: {
                        Text("Invite Ready for \(created.invite.name)")
                    }
                }

                // 4. Pending Invites
                if !store.invites.isEmpty {
                    Section("Pending Invites") {
                        ForEach(store.invites) { inv in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(inv.name)
                                        .font(.subheadline.weight(.medium))
                                    Text("\(inv.role.label) · \(inv.minutesRemaining)m left")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Button("Cancel", role: .destructive) {
                                    Task { await store.cancelInvite(inv) }
                                }
                                .font(.caption.weight(.medium))
                                .buttonStyle(.borderless)
                            }
                        }
                    }
                }

                // 5. Connected Agents
                Section("Connected Agents (\(store.agents.count))") {
                    if store.agents.isEmpty {
                        Text("No agents connected yet.")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    } else {
                        ForEach(store.agents) { agent in
                            VStack(alignment: .leading, spacing: 10) {
                                HStack(alignment: .firstTextBaseline) {
                                    HStack(spacing: 7) {
                                        Circle()
                                            .fill(agent.isRevoked ? Color.red : Color.green)
                                            .frame(width: 7, height: 7)
                                        Text(agent.name)
                                            .font(.subheadline.weight(.semibold))
                                            .strikethrough(agent.isRevoked)
                                            .foregroundStyle(agent.isRevoked ? .secondary : .primary)
                                    }

                                    Spacer()

                                    Text(agent.isRevoked ? "Revoked" : agent.lastActiveLabel)
                                        .font(.caption.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }

                                HStack(spacing: 14) {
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
                                        HStack(spacing: 4) {
                                            Text(agent.role.label)
                                            Image(systemName: "chevron.up.chevron.down")
                                                .font(.caption2)
                                        }
                                        .font(.caption.weight(.medium))
                                        .foregroundStyle(.primary)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 5)
                                        .background(Color(.secondarySystemFill), in: RoundedRectangle(cornerRadius: 7))
                                    }
                                    .disabled(agent.isRevoked)

                                    Spacer()

                                    Button(agent.isRevoked ? "Restore" : "Revoke") {
                                        Task { await store.updateAgent(agent, revoked: !agent.isRevoked) }
                                    }
                                    .font(.caption.weight(.medium))
                                    .foregroundStyle(agent.isRevoked ? Color.primary : Color.orange)
                                    .buttonStyle(.borderless)

                                    Button("Remove", role: .destructive) {
                                        Task { await store.deleteAgent(agent) }
                                    }
                                    .font(.caption.weight(.medium))
                                    .buttonStyle(.borderless)
                                }
                            }
                            .padding(.vertical, 4)
                        }
                    }
                }
            }
            .listStyle(.insetGrouped)
            .navigationTitle("Agents")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Done") { dismiss() }
                        .fontWeight(.medium)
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
