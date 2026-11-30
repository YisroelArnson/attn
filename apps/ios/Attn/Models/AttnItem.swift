import Foundation

enum AttnKind: String, Codable, Sendable {
    case update
    case question
}

enum AttnStatus: String, Codable, CaseIterable, Sendable {
    case open
    case done

    var label: String {
        switch self {
        case .open: "Open"
        case .done: "Done"
        }
    }
}

struct AttnItem: Identifiable, Codable, Hashable, Sendable {
    let id: String
    let text: String
    let context: String?
    let kind: AttnKind
    let source: String?
    let project: String?
    let url: String?
    let agentId: String?
    var status: AttnStatus
    var reply: String?
    var seenAt: Double?
    var snoozedUntil: Double?
    let createdAt: Double
    var updatedAt: Double

    var isCurrentlySnoozed: Bool {
        guard let snoozedUntil else { return false }
        return snoozedUntil > Date().timeIntervalSince1970 * 1000.0
    }

    var snoozeRemainingLabel: String? {
        guard let snoozedUntil else { return nil }
        let remainingSec = snoozedUntil / 1000.0 - Date().timeIntervalSince1970
        guard remainingSec > 0 else { return nil }
        let minutes = max(1, Int((remainingSec / 60.0).rounded()))
        if minutes < 60 { return "in \(minutes)m" }
        let hours = Int((Double(minutes) / 60.0).rounded())
        if hours < 24 { return "in \(hours)h" }
        return Date(timeIntervalSince1970: snoozedUntil / 1000.0)
            .formatted(.dateTime.month(.abbreviated).day())
    }

    var resolvedURLString: String? {
        guard let raw = url?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        // Rewrite T3 Code's internal markdown thread links into the registered OS scheme (t3code://)
        if raw.lowercased().hasPrefix("t3-thread://v2/") {
            let suffix = raw.dropFirst("t3-thread://v2/".count)
            return "t3code://threads/\(suffix)"
        }
        if raw.lowercased().hasPrefix("t3-thread://v1/") {
            let suffix = raw.dropFirst("t3-thread://v1/".count)
            return "t3code://threads/\(suffix)"
        }
        return raw
    }

    var parsedURL: URL? {
        guard let resolvedURLString else { return nil }
        return URL(string: resolvedURLString)
    }

    var createdDate: Date {
        Date(timeIntervalSince1970: createdAt / 1000.0)
    }

    var relativeTime: String {
        let seconds = max(0, Int(Date().timeIntervalSince(createdDate)))
        if seconds < 45 { return "now" }
        let minutes = seconds / 60
        if minutes < 60 { return "\(minutes)m" }
        let hours = minutes / 60
        if hours < 24 { return "\(hours)h" }
        let days = hours / 24
        if days < 7 { return "\(days)d" }
        return createdDate.formatted(.dateTime.month(.abbreviated).day())
    }

    var shortDayLabel: String {
        createdDate.formatted(.dateTime.month(.abbreviated).day())
    }

    var displaySender: String {
        if let source, !source.isEmpty { return source }
        if let project, !project.isEmpty { return project }
        return "agent"
    }

    var contextSnippet: String? {
        guard let context else { return nil }
        let parts = context
            .components(separatedBy: .newlines)
            .map { line in
                line
                    .trimmingCharacters(in: .whitespaces)
                    .replacingOccurrences(of: "^[•\\-*]\\s*", with: "", options: .regularExpression)
                    .trimmingCharacters(in: .whitespaces)
            }
            .filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }

    var metadataLine: String {
        [source, project, relativeTime]
            .compactMap { value in
                guard let value, !value.isEmpty else { return nil }
                return value
            }
            .joined(separator: " · ")
    }
}

struct ItemsResponse: Codable, Sendable {
    let items: [AttnItem]
}

struct SingleItemResponse: Codable, Sendable {
    let item: AttnItem
}

enum AgentRole: String, Codable, CaseIterable, Sendable, Identifiable {
    case write
    case readOwn = "read_own"
    case readAll = "read_all"
    case admin

    var id: String { rawValue }

    var label: String {
        switch self {
        case .write: "Write only"
        case .readOwn: "Write + Read own"
        case .readAll: "Write + Read all"
        case .admin: "Full access"
        }
    }

    var hint: String {
        switch self {
        case .write: "Can post items only; cannot read anything."
        case .readOwn: "Can post and read back only items it created."
        case .readAll: "Can post and read the entire board (read-only)."
        case .admin: "Can post, read all, and mark items done."
        }
    }
}

struct AttnAgent: Identifiable, Codable, Hashable, Sendable {
    let id: String
    var name: String
    var role: AgentRole
    var project: String?
    let tokenPrefix: String
    var revokedAt: Double?
    var lastUsedAt: Double?
    let createdAt: Double
    var updatedAt: Double

    var isRevoked: Bool { revokedAt != nil }

    var lastActiveLabel: String {
        guard let lastUsedAt else { return "Never used" }
        let seconds = max(0, Int(Date().timeIntervalSince(Date(timeIntervalSince1970: lastUsedAt / 1000.0))))
        if seconds < 45 { return "Active now" }
        let minutes = seconds / 60
        if minutes < 60 { return "Active \(minutes)m ago" }
        let hours = minutes / 60
        if hours < 24 { return "Active \(hours)h ago" }
        return "Active \(hours / 24)d ago"
    }
}

struct AttnInvite: Identifiable, Codable, Hashable, Sendable {
    let id: String
    let name: String
    let role: AgentRole
    let project: String?
    let expiresAt: Double
    let claimedAt: Double?
    let agentId: String?
    let createdAt: Double

    var minutesRemaining: Int {
        let diff = expiresAt / 1000.0 - Date().timeIntervalSince1970
        return max(1, Int((diff / 60.0).rounded()))
    }
}

struct AgentsListResponse: Codable, Sendable {
    let agents: [AttnAgent]
}

struct SingleAgentResponse: Codable, Sendable {
    let agent: AttnAgent
}

struct InvitesListResponse: Codable, Sendable {
    let invites: [AttnInvite]
}

struct CreatedInviteResponse: Codable, Sendable {
    let invite: AttnInvite
    let claimUrl: String
    let botPrompt: String
    let localAgentPrompt: String
}
