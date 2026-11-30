import Foundation
import Observation

enum AttnClientError: LocalizedError {
    case missingServerURL
    case invalidURL
    case unauthorized
    case httpStatus(Int)

    var errorDescription: String? {
        switch self {
        case .missingServerURL:
            "Set your attn server URL in Settings or scan the QR code from the web app."
        case .invalidURL:
            "Server URL is not valid."
        case .unauthorized:
            "Unauthorized — check your Owner Token in Settings."
        case .httpStatus(let code):
            "Server returned HTTP \(code)."
        }
    }
}

struct AttnToast: Identifiable, Equatable {
    let id = UUID()
    var message: String
    var systemImage: String
    var actionLabel: String?
    var isError = false
}

@MainActor
@Observable
final class AttnStore {
    var serverURL: String {
        didSet {
            let clean = serverURL.trimmingCharacters(in: .whitespacesAndNewlines)
                .trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            if clean != serverURL {
                serverURL = clean
                return
            }
            UserDefaults.standard.set(clean, forKey: "attn.serverURL")
            etag = nil
            knownItemIDs = []
            hasLoadedItems = false
        }
    }

    var ownerToken: String {
        didSet {
            KeychainStore.saveToken(ownerToken)
            etag = nil
        }
    }

    var items: [AttnItem] = []
    var doneItems: [AttnItem] = []
    var agents: [AttnAgent] = []
    var invites: [AttnInvite] = []
    var isLoading = false
    var errorMessage: String?
    /// Errors from the Agents screen (shown there, not as queue toasts).
    var agentsError: String?
    /// The one toast on screen. A new toast replaces the current one.
    private(set) var toast: AttnToast?

    let haptics = Haptics()

    private var etag: String?
    private var doneEtag: String?
    private var toastAction: (() -> Void)?
    private var toastTask: Task<Void, Never>?
    private var refreshErrorToastID: UUID?
    private var knownItemIDs: Set<String> = []
    private var hasLoadedItems = false

    init() {
        self.serverURL = UserDefaults.standard.string(forKey: "attn.serverURL") ?? ""
        self.ownerToken = KeychainStore.loadToken()
    }

    var isConfigured: Bool {
        !serverURL.isEmpty
    }

    func applyPairingURL(_ url: URL) -> Bool {
        guard url.scheme?.lowercased() == "attn",
              url.host?.lowercased() == "connect",
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false)
        else {
            return false
        }
        if let rawURL = components.queryItems?.first(where: { $0.name == "url" })?.value,
           !rawURL.isEmpty {
            serverURL = rawURL
        }
        if let token = components.queryItems?.first(where: { $0.name == "token" })?.value {
            ownerToken = token
        }
        errorMessage = nil
        return isConfigured
    }

    func refresh(force: Bool = false, quiet: Bool = false) async {
        guard isConfigured else {
            items = []
            doneItems = []
            return
        }
        if force {
            etag = nil
            doneEtag = nil
        }
        if items.isEmpty && doneItems.isEmpty {
            isLoading = true
        }
        defer { isLoading = false }

        do {
            async let openFetch = fetchStatusList(.open, cachedEtag: force ? nil : etag)
            async let doneFetch = fetchStatusList(.done, cachedEtag: force ? nil : doneEtag)
            let (openRes, doneRes) = try await (openFetch, doneFetch)

            if let openRes {
                let arrived = Set(openRes.items.map(\.id)).subtracting(knownItemIDs)
                if hasLoadedItems && !arrived.isEmpty {
                    haptics.fire(.arrival)
                }
                self.items = openRes.items
                self.etag = openRes.etag
                knownItemIDs.formUnion(openRes.items.map(\.id))
                hasLoadedItems = true
            }
            if let doneRes {
                self.doneItems = doneRes.items
                self.doneEtag = doneRes.etag
                knownItemIDs.formUnion(doneRes.items.map(\.id))
            }
            self.errorMessage = nil
            if let refreshErrorToastID, toast?.id == refreshErrorToastID {
                dismissToast()
            }
            refreshErrorToastID = nil
        } catch is CancellationError {
            // ignore task cancellation
        } catch let error as URLError where error.code == .cancelled {
            // ignore request cancellation
        } catch {
            let message = error.localizedDescription
            let isNew = message != errorMessage
            self.errorMessage = message
            if isNew && !quiet {
                showError(message, retry: { [weak self] in
                    Task { await self?.refresh(force: true) }
                })
                refreshErrorToastID = toast?.id
            }
        }
    }

    /// Loads agent names for the peek header. Failures are silent (older servers / scoped tokens).
    func loadAgentsQuietly() async {
        guard isConfigured,
              let data = try? await authedRequest(path: "/api/agents", method: "GET"),
              let decoded = try? JSONDecoder().decode(AgentsListResponse.self, from: data)
        else { return }
        agents = decoded.agents
    }

    func agentName(for item: AttnItem) -> String? {
        guard let agentId = item.agentId else { return nil }
        return agents.first(where: { $0.id == agentId })?.name
    }

    private func fetchStatusList(_ status: AttnStatus, cachedEtag: String?) async throws -> (items: [AttnItem], etag: String?)? {
        guard let url = URL(string: "\(serverURL)/api/items?status=\(status.rawValue)&limit=100") else {
            throw AttnClientError.invalidURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = "GET"
        request.timeoutInterval = 12
        if !ownerToken.isEmpty {
            request.setValue("Bearer \(ownerToken)", forHTTPHeaderField: "Authorization")
        }
        if let cachedEtag {
            request.setValue(cachedEtag, forHTTPHeaderField: "If-None-Match")
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard let http = response as? HTTPURLResponse else { return nil }
        if http.statusCode == 304 { return nil }
        if http.statusCode == 401 { throw AttnClientError.unauthorized }
        guard (200...299).contains(http.statusCode) else {
            throw AttnClientError.httpStatus(http.statusCode)
        }
        let decoded = try JSONDecoder().decode(ItemsResponse.self, from: data)
        return (decoded.items, http.value(forHTTPHeaderField: "ETag"))
    }

    func addQuickNote(_ text: String) async {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty, isConfigured else { return }
        do {
            let payload: [String: Any] = [
                "text": trimmed,
                "kind": "update",
                "source": "you",
                "project": "Notes",
            ]
            let body = try JSONSerialization.data(withJSONObject: payload)
            _ = try await authedRequest(path: "/api/items", method: "POST", body: body)
            await refresh(force: true)
        } catch {
            showError(error.localizedDescription, retry: { [weak self] in
                Task { await self?.addQuickNote(trimmed) }
            })
        }
    }

    func markSeen(_ item: AttnItem) {
        guard item.seenAt == nil else { return }
        let nowMs = Date().timeIntervalSince1970 * 1000.0
        if let idx = items.firstIndex(where: { $0.id == item.id }) {
            items[idx].seenAt = nowMs
        }
        Task {
            try? await sendPatch(id: item.id, body: ["seenAt": nowMs])
        }
    }

    // MARK: - Mutations (optimistic, with Undo / Retry toasts)

    /// Archive an open item, or restore an archived one.
    func toggleStatus(_ item: AttnItem) {
        let archiving = item.status == .open
        let nextStatus: AttnStatus = archiving ? .done : .open
        var updated = item
        updated.status = nextStatus
        updated.snoozedUntil = nil
        replaceLocally(updated)

        if archiving { haptics.fire(.archived) }

        perform(
            id: item.id,
            body: ["status": nextStatus.rawValue, "snoozedUntil": NSNull()],
            failureVerb: archiving ? "archived" : "restored",
            retry: { [weak self] in self?.toggleStatus(item) }
        )
        showToast(
            AttnToast(
                message: archiving ? "Archived" : "Restored",
                systemImage: archiving ? "archivebox" : "arrow.uturn.backward",
                actionLabel: "Undo"
            ),
            action: { [weak self] in
                self?.undo(to: item, body: [
                    "status": item.status.rawValue,
                    "snoozedUntil": item.snoozedUntil ?? NSNull(),
                ])
            }
        )
    }

    /// Snooze for `minutes`, or wake when `minutes` is nil.
    func snooze(_ item: AttnItem, minutes: Int?) {
        let nextUntil: Double? = minutes.map { Date().timeIntervalSince1970 * 1000.0 + Double($0) * 60_000.0 }
        var updated = item
        updated.snoozedUntil = nextUntil
        replaceLocally(updated)
        haptics.fire(.snoozeCommitted)

        let label: String
        if let minutes {
            if minutes >= 60 * 24 {
                label = "Snoozed for \(minutes / (60 * 24) == 1 ? "24h" : "\(minutes / (60 * 24))d")"
            } else if minutes >= 60 {
                label = "Snoozed for \(minutes / 60)h"
            } else {
                label = "Snoozed for \(minutes)m"
            }
        } else {
            label = "Unsnoozed"
        }

        perform(
            id: item.id,
            body: ["snoozedUntil": nextUntil ?? NSNull()],
            failureVerb: minutes == nil ? "unsnoozed" : "snoozed",
            retry: { [weak self] in self?.snooze(item, minutes: minutes) }
        )
        showToast(
            AttnToast(message: label, systemImage: minutes == nil ? "bell" : "clock", actionLabel: "Undo"),
            action: { [weak self] in
                self?.undo(to: item, body: ["snoozedUntil": item.snoozedUntil ?? NSNull()])
            }
        )
    }

    /// Pin (sets `pinnedAt` to now) or unpin (clears it).
    func togglePin(_ item: AttnItem) {
        let pinning = !item.isPinned
        let nextPinnedAt: Double? = pinning ? Date().timeIntervalSince1970 * 1000.0 : nil
        var updated = item
        updated.pinnedAt = nextPinnedAt
        replaceLocally(updated)
        haptics.fire(.pinToggled)

        perform(
            id: item.id,
            body: ["pinnedAt": nextPinnedAt ?? NSNull()],
            failureVerb: pinning ? "pinned" : "unpinned",
            retry: { [weak self] in self?.togglePin(item) }
        )
        showToast(
            AttnToast(
                message: pinning ? "Pinned" : "Unpinned",
                systemImage: pinning ? "pin" : "pin.slash",
                actionLabel: "Undo"
            ),
            action: { [weak self] in
                self?.undo(to: item, body: ["pinnedAt": item.pinnedAt ?? NSNull()])
            }
        )
    }

    // MARK: - Toasts

    func performToastAction() {
        let action = toastAction
        dismissToast()
        action?()
    }

    func dismissToast() {
        toastTask?.cancel()
        toast = nil
        toastAction = nil
    }

    private func showToast(_ next: AttnToast, action: (() -> Void)?) {
        toastTask?.cancel()
        toast = next
        toastAction = action
        if next.isError {
            haptics.fire(.error)
            return
        }
        let id = next.id
        toastTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(4))
            guard !Task.isCancelled, let self, self.toast?.id == id else { return }
            self.toast = nil
            self.toastAction = nil
        }
    }

    /// A dismissible error toast with no action, for UI-level problems (e.g. an unopenable link).
    func showNotice(_ message: String) {
        showError(message, retry: nil)
    }

    private func showError(_ message: String, retry: (() -> Void)?) {
        showToast(
            AttnToast(
                message: message,
                systemImage: "exclamationmark.circle",
                actionLabel: retry == nil ? nil : "Retry",
                isError: true
            ),
            action: retry
        )
    }

    private func undo(to snapshot: AttnItem, body: [String: Any]) {
        haptics.fire(.undo)
        replaceLocally(snapshot)
        perform(
            id: snapshot.id,
            body: body,
            failureVerb: "undone",
            retry: { [weak self] in self?.undo(to: snapshot, body: body) }
        )
    }

    /// Puts `item` into the right list (open/done) at its current position or at the top.
    private func replaceLocally(_ item: AttnItem) {
        etag = nil
        doneEtag = nil
        let target = item.status == .open ? \AttnStore.items : \AttnStore.doneItems
        let other = item.status == .open ? \AttnStore.doneItems : \AttnStore.items
        self[keyPath: other].removeAll { $0.id == item.id }
        if let idx = self[keyPath: target].firstIndex(where: { $0.id == item.id }) {
            self[keyPath: target][idx] = item
        } else {
            self[keyPath: target].insert(item, at: 0)
        }
    }

    private func perform(id: String, body: [String: Any], failureVerb: String, retry: @escaping () -> Void) {
        let payload = body
        Task {
            do {
                try await sendPatch(id: id, body: payload)
            } catch {
                await refresh(force: true, quiet: true)
                let message = (error as? URLError) != nil
                    ? "Offline, not \(failureVerb)"
                    : "Not \(failureVerb): \(error.localizedDescription)"
                showError(message, retry: retry)
            }
        }
    }

    private func sendPatch(id: String, body: [String: Any]) async throws {
        guard let url = URL(string: "\(serverURL)/api/items/\(id)") else {
            throw AttnClientError.invalidURL
        }
        var request = URLRequest(url: url)
        request.httpMethod = "PATCH"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if !ownerToken.isEmpty {
            request.setValue("Bearer \(ownerToken)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONSerialization.data(withJSONObject: body)

        let (_, response) = try await URLSession.shared.data(for: request)
        if let http = response as? HTTPURLResponse {
            if http.statusCode == 401 { throw AttnClientError.unauthorized }
            guard (200...299).contains(http.statusCode) else {
                throw AttnClientError.httpStatus(http.statusCode)
            }
        }
    }

    // MARK: - Connected Bots & One-Time Invites

    func refreshAgentsAndInvites() async {
        guard isConfigured else { return }
        do {
            async let agentsData = authedRequest(path: "/api/agents", method: "GET")
            async let invitesData = authedRequest(path: "/api/invites", method: "GET")
            let (aData, iData) = try await (agentsData, invitesData)
            self.agents = try JSONDecoder().decode(AgentsListResponse.self, from: aData).agents
            self.invites = try JSONDecoder().decode(InvitesListResponse.self, from: iData).invites
            self.agentsError = nil
        } catch {
            self.agentsError = error.localizedDescription
        }
    }

    func createInvite(name: String? = nil, role: AgentRole = .readOwn, project: String? = nil) async throws -> CreatedInviteResponse {
        var payload: [String: Any] = ["role": role.rawValue]
        if let name, !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            payload["name"] = name.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        if let project, !project.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            payload["project"] = project.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let body = try JSONSerialization.data(withJSONObject: payload)
        let data = try await authedRequest(path: "/api/invites", method: "POST", body: body)
        let created = try JSONDecoder().decode(CreatedInviteResponse.self, from: data)
        await refreshAgentsAndInvites()
        return created
    }

    func cancelInvite(_ invite: AttnInvite) async {
        invites.removeAll { $0.id == invite.id }
        _ = try? await authedRequest(path: "/api/invites/\(invite.id)", method: "DELETE")
    }

    func updateAgent(_ agent: AttnAgent, name: String? = nil, role: AgentRole? = nil, revoked: Bool? = nil) async {
        var payload: [String: Any] = [:]
        if let name {
            let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { payload["name"] = trimmed }
        }
        if let role { payload["role"] = role.rawValue }
        if let revoked { payload["revoked"] = revoked }
        guard !payload.isEmpty else { return }

        do {
            let body = try JSONSerialization.data(withJSONObject: payload)
            let data = try await authedRequest(path: "/api/agents/\(agent.id)", method: "PATCH", body: body)
            let updated = try JSONDecoder().decode(SingleAgentResponse.self, from: data).agent
            if let idx = agents.firstIndex(where: { $0.id == updated.id }) {
                agents[idx] = updated
            }
        } catch {
            self.agentsError = error.localizedDescription
            await refreshAgentsAndInvites()
        }
    }

    func deleteAgent(_ agent: AttnAgent) async {
        agents.removeAll { $0.id == agent.id }
        do {
            _ = try await authedRequest(path: "/api/agents/\(agent.id)", method: "DELETE")
        } catch {
            self.agentsError = error.localizedDescription
            await refreshAgentsAndInvites()
        }
    }

    private func authedRequest(path: String, method: String, body: Data? = nil) async throws -> Data {
        guard isConfigured else { throw AttnClientError.missingServerURL }
        guard let url = URL(string: "\(serverURL)\(path)") else { throw AttnClientError.invalidURL }
        var request = URLRequest(url: url)
        request.httpMethod = method
        request.timeoutInterval = 12
        if !ownerToken.isEmpty {
            request.setValue("Bearer \(ownerToken)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        if let http = response as? HTTPURLResponse {
            if http.statusCode == 401 { throw AttnClientError.unauthorized }
            guard (200...299).contains(http.statusCode) else {
                throw AttnClientError.httpStatus(http.statusCode)
            }
        }
        return data
    }
}
