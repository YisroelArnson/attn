import SwiftUI
import UIKit

struct ItemRowView: View {
    let item: AttnItem
    let dateLabel: String?
    let onTap: () -> Void
    let onOpenLink: () -> Void
    let onToggleDone: () -> Void
    let onDelete: () -> Void

    private static let unreadPeriwinkle = Color(red: 0.482, green: 0.514, blue: 0.922)
    private static let questionAmber = Color(red: 0.91, green: 0.569, blue: 0.227)

    private var isUnread: Bool {
        item.seenAt == nil && item.status == .open
    }

    var body: some View {
        Button(action: onTap) {
            HStack(alignment: .top, spacing: 10) {
                // Soft periwinkle/amber unread dot gutter
                Group {
                    if isUnread {
                        Circle()
                            .fill(item.kind == .question ? Self.questionAmber : Self.unreadPeriwinkle)
                            .frame(width: 6.5, height: 6.5)
                    } else {
                        Color.clear.frame(width: 6.5, height: 6.5)
                    }
                }
                .padding(.top, 6.5)

                VStack(alignment: .leading, spacing: 3) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(item.displaySender)
                            .font(.subheadline.weight(isUnread ? .semibold : .medium))
                            .foregroundStyle(isUnread ? .primary : .secondary)
                            .lineLimit(1)

                        Spacer(minLength: 4)

                        if let dateLabel {
                            Text(dateLabel)
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.tertiary)
                        } else {
                            Text(item.relativeTime)
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.quaternary)
                        }
                    }

                    Text(item.text)
                        .font(.subheadline.weight(.regular))
                        .foregroundStyle(.primary)
                        .lineLimit(1)

                    if let snippet = item.contextSnippet {
                        Text(snippet)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }
            }
            .padding(.vertical, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .contextMenu {
            if item.parsedURL != nil {
                Button {
                    onOpenLink()
                } label: {
                    Label("Open Session", systemImage: "arrow.up.right.square")
                }
            }

            Button {
                onToggleDone()
            } label: {
                Label(
                    item.status == .open ? "Archive" : "Restore",
                    systemImage: item.status == .open ? "archivebox" : "arrow.uturn.backward"
                )
            }

            if let context = item.context, !context.isEmpty {
                Button {
                    UIPasteboard.general.string = context
                } label: {
                    Label("Copy Context", systemImage: "doc.on.doc")
                }
            }

            Divider()

            Button(role: .destructive) {
                onDelete()
            } label: {
                Label("Delete", systemImage: "trash")
            }
        } preview: {
            ContextPeekView(item: item)
        }
    }
}
