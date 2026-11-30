import SwiftUI
import UIKit

struct ItemRowView: View {
    let item: AttnItem
    let dateLabel: String?
    let snoozeLabel: String?
    let onTap: () -> Void
    let onLongPress: () -> Void

    private static let unreadPeriwinkle = Color(red: 0.482, green: 0.514, blue: 0.922)
    private static let questionAmber = Color(red: 0.91, green: 0.569, blue: 0.227)

    @State private var isPressing = false

    private var isUnread: Bool {
        item.seenAt == nil && item.status == .open && snoozeLabel == nil
    }

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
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

            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(item.displaySender)
                        .font(.subheadline.weight(isUnread ? .semibold : .medium))
                        .foregroundStyle(isUnread ? .primary : .secondary)
                        .lineLimit(1)

                    if let project = item.project, !project.isEmpty, project != item.displaySender {
                        Text(project)
                            .font(.caption)
                            .foregroundStyle(.tertiary)
                            .lineLimit(1)
                    }

                    Spacer(minLength: 4)

                    if let snoozeLabel {
                        Text(snoozeLabel)
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                    } else if let dateLabel {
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
                    .font(.subheadline)
                    .foregroundStyle(.primary)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)

                if let snippet = item.contextSnippet {
                    Text(snippet)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 4)
        .scaleEffect(isPressing ? 0.985 : 1.0)
        .animation(.snappy(duration: 0.14), value: isPressing)
        .contentShape(Rectangle())
        .onTapGesture {
            onTap()
        }
        .onLongPressGesture(
            minimumDuration: 0.30,
            maximumDistance: 18,
            perform: {
                let generator = UIImpactFeedbackGenerator(style: .medium)
                generator.impactOccurred()
                onLongPress()
            },
            onPressingChanged: { pressing in
                isPressing = pressing
            }
        )
    }
}
