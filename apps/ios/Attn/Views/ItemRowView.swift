import SwiftUI
import UIKit

struct ItemRowView: View {
    let item: AttnItem
    let onTap: () -> Void
    let onOpenLink: () -> Void
    let onToggleDone: () -> Void
    let onDelete: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(alignment: .top, spacing: 12) {
                Circle()
                    .fill(dotColor)
                    .frame(width: 8, height: 8)
                    .padding(.top, 6)

                VStack(alignment: .leading, spacing: 4) {
                    Text(item.text)
                        .font(.body.weight(.medium))
                        .foregroundStyle(.primary)
                        .lineLimit(3)
                        .multilineTextAlignment(.leading)

                    HStack(spacing: 6) {
                        if item.kind == .question {
                            Text("Question")
                                .font(.caption2.weight(.semibold))
                                .foregroundStyle(.orange)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(Color.orange.opacity(0.14), in: Capsule())
                        }

                        Text(item.metadataLine)
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }

                Spacer(minLength: 4)

                if item.parsedURL != nil {
                    Image(systemName: "arrow.up.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.tertiary)
                        .padding(.top, 4)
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
                    item.status == .open ? "Mark Done" : "Reopen",
                    systemImage: item.status == .open ? "checkmark.circle" : "arrow.uturn.backward.circle"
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

    private var dotColor: Color {
        if item.kind == .question {
            return item.seenAt == nil ? .orange : .orange.opacity(0.45)
        }
        return item.seenAt == nil ? .secondary.opacity(0.6) : .secondary.opacity(0.22)
    }
}
