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
        }
    }

    var ownerToken: String {
        didSet {
            KeychainStore.saveToken(ownerToken)
            etag = nil
        }
    }

    var selectedStatus: AttnStatus = .open
    var items: [AttnItem] = []
    var doneItems: [AttnItem] = []
    var agents: [AttnAgent] = []
    var invites: [AttnInvite] = []
    var isLoading = false
    var errorMessage: String?
    var undoCandidate: (label: String, item: AttnItem, previousStatus: AttnStatus, previousSnoozedUntil: Double?)?

    private var etag: String?
    private var doneEtag: String?
    private var undoTask: Task<Void, Never>?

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

    func refresh(force: Bool = false) async {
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
                self.items = openRes.items
                self.etag = openRes.etag
            }
            if let doneRes {
                self.doneItems = doneRes.items
                self.doneEtag = doneRes.etag
            }
            self.errorMessage = nil
        } catch is CancellationError {
            // ignore task cancellation
        } catch {
            self.errorMessage = error.localizedDescription
        }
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
            self.errorMessage = error.localizedDescription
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

    func toggleStatus(_ item: AttnItem) {
        let nextStatus: AttnStatus = item.status == .open ? .done : .open
        let previousStatus = item.status
        let previousSnooze = item.snoozedUntil
        var updated = item
        updated.status = nextStatus
        updated.snoozedUntil = nil

        if nextStatus == .done {
            items.removeAll { $0.id == item.id }
            doneItems.removeAll { $0.id == item.id }
            doneItems.insert(updated, at: 0)
        } else {
            doneItems.removeAll { $0.id == item.id }
            items.removeAll { $0.id == item.id }
            items.insert(updated, at: 0)
        }
        etag = nil
        doneEtag = nil
        scheduleUndo(
            label: nextStatus == .done ? "Archived" : "Restored",
            item: item,
            previousStatus: previousStatus,
            previousSnoozedUntil: previousSnooze
        )

        Task {
            do {
                try await sendPatch(id: item.id, body: ["status": nextStatus.rawValue, "snoozedUntil": NSNull()])
            } catch {
                self.errorMessage = error.localizedDescription
                await refresh(force: true)
            }
        }
    }

    func snooze(_ item: AttnItem, minutes: Int?) {
        let previousSnooze = item.snoozedUntil
        let nextUntil: Double? = minutes.map { Date().timeIntervalSince1970 * 1000.0 + Double($0) * 60_000.0 }

        if let idx = items.firstIndex(where: { $0.id == item.id }) {
            items[idx].snoozedUntil = nextUntil
        }
        etag = nil

        let label: String
        if let minutes {
            if minutes >= 60 * 24 {
                label = "Snoozed for 24h"
            } else if minutes >= 60 {
                label = "Snoozed for \(minutes / 60)h"
            } else {
                label = "Snoozed for \(minutes)m"
            }
        } else {
            label = "Unsnoozed"
        }

        scheduleUndo(
            label: label,
            item: item,
            previousStatus: item.status,
            previousSnoozedUntil: previousSnooze
        )

        Task {
            do {
                let value: Any = nextUntil ?? NSNull()
                try await sendPatch(id: item.id, body: ["snoozedUntil": value])
            } catch {
                self.errorMessage = error.localizedDescription
                await refresh(force: true)
            }
        }
    }

    func undoLastToggle() {
        guard let candidate = undoCandidate else { return }
        undoCandidate = nil
        undoTask?.cancel()
        etag = nil
        doneEtag = nil

        Task {
            do {
                let snoozeVal: Any = candidate.previousSnoozedUntil ?? NSNull()
                try await sendPatch(
                    id: candidate.item.id,
                    body: [
                        "status": candidate.previousStatus.rawValue,
                        "snoozedUntil": snoozeVal,
                    ]
                )
                await refresh(force: true)
            } catch {
                self.errorMessage = error.localizedDescription
            }
        }
    }

    func delete(_ item: AttnItem) {
        items.removeAll { $0.id == item.id }
        doneItems.removeAll { $0.id == item.id }
        etag = nil
        doneEtag = nil

        Task {
            do {
                guard let url = URL(string: "\(serverURL)/api/items/\(item.id)") else { return }
                var request = URLRequest(url: url)
                request.httpMethod = "DELETE"
                if !ownerToken.isEmpty {
                    request.setValue("Bearer \(ownerToken)", forHTTPHeaderField: "Authorization")
                }
                let (_, response) = try await URLSession.shared.data(for: request)
                if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                    throw AttnClientError.httpStatus(http.statusCode)
                }
            } catch {
                self.errorMessage = error.localizedDescription
                await refresh(force: true)
            }
        }
    }

    private func scheduleUndo(label: String, item: AttnItem, previousStatus: AttnStatus, previousSnoozedUntil: Double?) {
        undoTask?.cancel()
        undoCandidate = (label, item, previousStatus, previousSnoozedUntil)
        undoTask = Task {
            try? await Task.sleep(for: .seconds(4.5))
            if !Task.isCancelled {
                undoCandidate = nil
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
            self.errorMessage = nil
        } catch {
            self.errorMessage = error.localizedDescription
        }
    }

    func createInvite(name: String, role: AgentRole, project: String?) async throws -> CreatedInviteResponse {
        var payload: [String: Any] = ["name": name, "role": role.rawValue]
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

    func updateAgent(_ agent: AttnAgent, role: AgentRole? = nil, revoked: Bool? = nil) async {
        var payload: [String: Any] = [:]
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
            self.errorMessage = error.localizedDescription
            await refreshAgentsAndInvites()
        }
    }

    func deleteAgent(_ agent: AttnAgent) async {
        agents.removeAll { $0.id == agent.id }
        do {
            _ = try await authedRequest(path: "/api/agents/\(agent.id)", method: "DELETE")
        } catch {
            self.errorMessage = error.localizedDescription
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
