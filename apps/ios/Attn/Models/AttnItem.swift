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
    let createdAt: Double
    var updatedAt: Double

    var parsedURL: URL? {
        guard let url, !url.isEmpty else { return nil }
        return URL(string: url)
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
