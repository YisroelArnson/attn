import SwiftUI

struct ContextPeekView: View {
    let item: AttnItem

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 8) {
                Circle()
                    .fill(item.kind == .question ? Color.orange : Color.secondary.opacity(0.45))
                    .frame(width: 8, height: 8)

                Text(item.kind == .question ? "Question" : "Update")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(item.kind == .question ? Color.orange : .secondary)

                if let source = item.source, !source.isEmpty {
                    Text("· \(source)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                Spacer()

                Text(item.relativeTime)
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.tertiary)
            }

            Text(item.text)
                .font(.headline)
                .foregroundStyle(.primary)
                .fixedSize(horizontal: false, vertical: true)

            Divider()

            if let context = item.context, !context.isEmpty {
                Text(context)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineSpacing(3)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                Text("No extra catch-up context attached.")
                    .font(.subheadline)
                    .foregroundStyle(.tertiary)
            }

            if let project = item.project, !project.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: "folder")
                        .font(.caption2)
                    Text(project)
                        .font(.caption.weight(.medium))
                }
                .foregroundStyle(.secondary)
                .padding(.top, 2)
            }

            if let displayURL = item.resolvedURLString, !displayURL.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: "arrow.up.right.square")
                        .font(.caption2)
                    Text(displayURL)
                        .font(.caption.monospaced())
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                .foregroundStyle(.tint)
            }
        }
        .padding(18)
        .frame(maxWidth: 340, alignment: .leading)
        .background(Color(.secondarySystemBackground))
    }
}
