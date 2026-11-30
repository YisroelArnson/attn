import SwiftUI
import UIKit

struct ContextPeekView: View {
    let item: AttnItem
    var notice: String? = nil
    var onOpenSession: (() -> Void)? = nil
    var onSnooze: ((Int?) -> Void)? = nil
    var onToggleDone: (() -> Void)? = nil
    var onDelete: (() -> Void)? = nil

    @State private var copiedContext = false

    private static let unreadPeriwinkle = Color(red: 0.482, green: 0.514, blue: 0.922)
    private static let questionAmber = Color(red: 0.91, green: 0.569, blue: 0.227)

    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    if let notice {
                        HStack(spacing: 10) {
                            Image(systemName: "laptopcomputer")
                                .foregroundStyle(.secondary)
                            Text(notice)
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                            Spacer()
                            if let link = item.resolvedURLString {
                                Button("Copy") {
                                    UIPasteboard.general.string = link
                                }
                                .font(.footnote.weight(.semibold))
                            }
                        }
                        .padding(12)
                        .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 12))
                    }

                    // Metadata line
                    HStack(spacing: 8) {
                        Circle()
                            .fill(item.kind == .question ? Self.questionAmber : Self.unreadPeriwinkle)
                            .frame(width: 7, height: 7)

                        Text(item.displaySender)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.primary)

                        if let project = item.project, !project.isEmpty, project != item.displaySender {
                            Text("· \(project)")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }

                        Spacer()

                        Text(item.relativeTime)
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.tertiary)
                    }

                    // Full headline
                    Text(item.text)
                        .font(.title3.weight(.semibold))
                        .foregroundStyle(.primary)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)

                    // Scrollable full context block
                    VStack(alignment: .leading, spacing: 8) {
                        Text("CONTEXT")
                            .font(.system(size: 11, weight: .medium))
                            .tracking(1.0)
                            .foregroundStyle(.tertiary)

                        if let context = item.context, !context.isEmpty {
                            Text(context)
                                .font(.body)
                                .foregroundStyle(.primary)
                                .lineSpacing(5)
                                .fixedSize(horizontal: false, vertical: true)
                                .textSelection(.enabled)
                        } else {
                            Text("No additional context provided by the agent.")
                                .font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(16)
                    .background(Color(.secondarySystemBackground), in: RoundedRectangle(cornerRadius: 14))

                    if let displayURL = item.resolvedURLString, !displayURL.isEmpty {
                        HStack(spacing: 8) {
                            Image(systemName: "link")
                                .font(.caption)
                                .foregroundStyle(.tertiary)
                            Text(displayURL)
                                .font(.caption.monospaced())
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                                .textSelection(.enabled)
                        }
                        .padding(.horizontal, 2)
                    }
                }
                .padding(.horizontal, 20)
                .padding(.top, 12)
                .padding(.bottom, 24)
            }

            Divider()

            // Sticky clean action footer
            VStack(spacing: 12) {
                if item.status == .open, let onSnooze {
                    HStack(spacing: 8) {
                        Text("Snooze")
                            .font(.caption.weight(.medium))
                            .foregroundStyle(.secondary)

                        Spacer()

                        if item.isCurrentlySnoozed {
                            Button("Wake") { onSnooze(nil) }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                        } else {
                            Button("10m") { onSnooze(10) }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            Button("1h") { onSnooze(60) }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                            Button("24h") { onSnooze(60 * 24) }
                                .buttonStyle(.bordered)
                                .controlSize(.small)
                        }
                    }
                }

                HStack(spacing: 10) {
                    if let context = item.context, !context.isEmpty {
                        Button {
                            UIPasteboard.general.string = context
                            copiedContext = true
                            Task {
                                try? await Task.sleep(for: .seconds(1.5))
                                copiedContext = false
                            }
                        } label: {
                            Label(copiedContext ? "Copied" : "Copy", systemImage: copiedContext ? "checkmark" : "doc.on.doc")
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.regular)
                    }

                    if let onToggleDone {
                        Button {
                            onToggleDone()
                        } label: {
                            Label(
                                item.status == .open ? "Archive" : "Restore",
                                systemImage: item.status == .open ? "archivebox" : "arrow.uturn.backward"
                            )
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.bordered)
                        .controlSize(.regular)
                    }

                    if item.parsedURL != nil, let onOpenSession {
                        Button {
                            onOpenSession()
                        } label: {
                            Label("Open", systemImage: "arrow.up.right")
                                .fontWeight(.semibold)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.primary)
                        .controlSize(.regular)
                    }
                }

                if let onDelete {
                    Button(role: .destructive) {
                        onDelete()
                    } label: {
                        Text("Delete permanently")
                            .font(.caption)
                    }
                    .padding(.top, 2)
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 14)
            .background(Color(.systemBackground))
        }
        .background(Color(.systemBackground))
    }
}
