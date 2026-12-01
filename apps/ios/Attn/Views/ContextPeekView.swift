import SwiftUI
import UIKit

/// Native iOS sheet for inspecting full Markdown context, code blocks, and actions.
struct ContextPeekSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    let item: AttnItem
    let agentName: String?
    let haptics: Haptics
    let onOpenSession: () -> Void
    let onTogglePin: () -> Void
    let onSnooze: (Int?) -> Void
    let onToggleArchive: () -> Void

    @State private var showSnoozePicker = false
    @State private var pickedSnooze: SnoozeOption?

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // Header: quiet eyebrow → commanding headline
            VStack(alignment: .leading, spacing: DS.Space.xs) {
                HStack(alignment: .firstTextBaseline, spacing: DS.Space.xs) {
                    Text(metaLine)
                        .font(DS.Font.caption)
                        .foregroundStyle(DS.Color.fg3)
                        .lineLimit(1)
                    Spacer(minLength: DS.Space.sm)
                    Text(item.isCurrentlySnoozed ? (item.snoozeRemainingLabel ?? item.relativeTime) : item.relativeTime)
                        .font(DS.Font.time)
                        .foregroundStyle(DS.Color.fg3)
                }

                Text(item.text)
                    .font(DS.Font.title)
                    .tracking(DS.Tracking.title)
                    .foregroundStyle(DS.Color.fg1)
                    .fixedSize(horizontal: false, vertical: true)
                    .textSelection(.enabled)
            }
            .padding(.horizontal, DS.Space.xl)
            .padding(.top, DS.Space.xxl)
            .padding(.bottom, DS.Space.lg)

            ScrollView {
                VStack(alignment: .leading, spacing: DS.Space.md) {
                    if let context = item.context?.trimmingCharacters(in: .whitespacesAndNewlines), !context.isEmpty {
                        MarkdownBlocksView(source: context)
                    } else {
                        Text("No additional details.")
                            .font(DS.Font.body)
                            .foregroundStyle(DS.Color.fg3)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, DS.Space.xl)
                .padding(.bottom, DS.Space.xl)
            }
            .scrollIndicators(.hidden)

            // Footer: primary Open session + quiet triage actions
            Group {
                if showSnoozePicker {
                    HStack(spacing: DS.Space.sm) {
                        DSSegmentedControl(
                            options: SnoozeOption.options(forSnoozed: item.isCurrentlySnoozed).map { ($0, $0.label) },
                            selection: pickedSnooze,
                            onSelect: pickSnooze
                        )
                        DSIconButton(systemImage: "xmark", label: "Cancel snooze") {
                            withAnimation(DS.Motion.spring(reduceMotion)) { showSnoozePicker = false }
                        }
                    }
                } else {
                    HStack(spacing: DS.Space.xs) {
                        if item.parsedURL != nil {
                            Button {
                                dismiss()
                                onOpenSession()
                            } label: {
                                HStack(spacing: DS.Space.xs) {
                                    Text("Open session")
                                    Image(systemName: "arrow.up.forward")
                                        .font(DS.Font.caption.weight(.semibold))
                                }
                            }
                            .buttonStyle(DSButtonStyle(variant: .primary, fullWidth: true))
                        } else {
                            Spacer(minLength: 0)
                        }

                        if item.status == .open {
                            DSIconButton(
                                systemImage: item.isPinned ? "pin.slash" : "pin",
                                label: item.isPinned ? "Unpin" : "Pin",
                                isActive: item.isPinned
                            ) {
                                dismiss()
                                onTogglePin()
                            }
                            if !item.isPinned {
                                DSIconButton(systemImage: "clock", label: "Snooze", isActive: item.isCurrentlySnoozed) {
                                    withAnimation(DS.Motion.spring(reduceMotion)) { showSnoozePicker = true }
                                }
                            }
                        }

                        DSIconButton(
                            systemImage: item.status == .open ? "archivebox" : "arrow.uturn.backward",
                            label: item.status == .open ? "Archive" : "Restore"
                        ) {
                            dismiss()
                            onToggleArchive()
                        }
                    }
                }
            }
            .padding(.horizontal, DS.Space.lg)
            .padding(.top, DS.Space.sm)
            .padding(.bottom, DS.Space.md)
        }
    }

    private var metaLine: String {
        [agentName, item.source, item.project]
            .compactMap { $0 }
            .reduce(into: [String]()) { acc, part in
                if !part.isEmpty && !acc.contains(part) { acc.append(part) }
            }
            .joined(separator: " · ")
    }

    private func pickSnooze(_ option: SnoozeOption) {
        guard pickedSnooze == nil else { return }
        haptics.fire(.snoozePicked)
        pickedSnooze = option
        Task {
            try? await Task.sleep(for: .milliseconds(220))
            dismiss()
            onSnooze(option.minutes)
        }
    }
}

/// Long-press peek: `container` surface, radius `lg`, no shadow, over the scrim (drawn by QueueView).
struct ContextPeekView: View {
    let item: AttnItem
    let agentName: String?
    let notice: String?
    let maxHeight: CGFloat
    let haptics: Haptics
    let onClose: () -> Void
    let onOpenSession: () -> Void
    let onTogglePin: () -> Void
    let onSnooze: (Int?) -> Void
    let onToggleArchive: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var dragOffset: CGFloat = 0
    @State private var showSnoozePicker = false
    @State private var pickedSnooze: SnoozeOption?

    var body: some View {
        VStack(spacing: 0) {
            header
                .contentShape(Rectangle())
                .gesture(dismissDrag)

            ViewThatFits(in: .vertical) {
                bodyContent
                ScrollView {
                    bodyContent
                }
                .scrollIndicators(.hidden)
            }

            footer
        }
        .frame(maxWidth: 600)
        .background(DS.Color.container, in: DS.Radius.shape(DS.Radius.lg))
        .offset(y: dragOffset)
        // Sized to content, capped at 70% of the viewport; scrolls inside beyond that.
        .frame(maxHeight: maxHeight, alignment: .bottom)
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape, onClose)
    }

    // MARK: Header: agent · source · project · time, then the headline

    private var header: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Capsule()
                .fill(DS.Color.borderStrong)
                .frame(width: 36, height: 4)
                .frame(maxWidth: .infinity)
                .padding(.top, DS.Space.sm)
                .accessibilityHidden(true)

            HStack(alignment: .firstTextBaseline, spacing: DS.Space.xs) {
                Text(metaLine)
                    .font(DS.Font.caption)
                    .foregroundStyle(DS.Color.fg3)
                    .lineLimit(1)

                Spacer(minLength: DS.Space.sm)

                Text(item.isCurrentlySnoozed ? (item.snoozeRemainingLabel ?? item.relativeTime) : item.relativeTime)
                    .font(DS.Font.time)
                    .foregroundStyle(DS.Color.fg3)
            }
            .padding(.top, DS.Space.xs)

            Text(item.text)
                .font(DS.Font.title)
                .tracking(DS.Tracking.title)
                .foregroundStyle(DS.Color.fg1)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
        .padding(.horizontal, DS.Space.xl)
        .padding(.bottom, DS.Space.lg)
    }

    private var metaLine: String {
        [agentName, item.source, item.project]
            .compactMap { $0 }
            .reduce(into: [String]()) { acc, part in
                if !part.isEmpty && !acc.contains(part) { acc.append(part) }
            }
            .joined(separator: " · ")
    }

    // MARK: Body: agent markdown in body / fg2

    private var bodyContent: some View {
        VStack(alignment: .leading, spacing: DS.Space.md) {
            if let notice {
                HStack(spacing: DS.Space.sm) {
                    Text(notice)
                        .font(DS.Font.caption)
                        .foregroundStyle(DS.Color.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: DS.Space.sm)
                    if let link = item.resolvedURLString {
                        Button("Copy link") { UIPasteboard.general.string = link }
                            .buttonStyle(DSButtonStyle(variant: .ghost))
                    }
                }
                .padding(.leading, DS.Space.md)
                .padding(.vertical, DS.Space.xs)
                .background(DS.Color.control, in: DS.Radius.shape(DS.Radius.sm))
            }

            if let context = item.context, !context.isEmpty {
                MarkdownBlocksView(source: context)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, DS.Space.xl)
        .padding(.bottom, DS.Space.xl)
    }

    // MARK: Footer: primary "Open session" + ghost icon buttons

    @ViewBuilder
    private var footer: some View {
        Group {
            if showSnoozePicker {
                HStack(spacing: DS.Space.sm) {
                    DSSegmentedControl(
                        options: SnoozeOption.options(forSnoozed: item.isCurrentlySnoozed).map { ($0, $0.label) },
                        selection: pickedSnooze,
                        onSelect: pickSnooze
                    )
                    DSIconButton(systemImage: "xmark", label: "Cancel snooze") {
                        withAnimation(DS.Motion.spring(reduceMotion)) { showSnoozePicker = false }
                    }
                }
            } else {
                HStack(spacing: DS.Space.xs) {
                    if item.parsedURL != nil {
                        Button(action: onOpenSession) {
                            HStack(spacing: DS.Space.xs) {
                                Text("Open session")
                                Image(systemName: "arrow.up.forward")
                                    .font(DS.Font.caption.weight(.semibold))
                            }
                        }
                        .buttonStyle(DSButtonStyle(variant: .primary, fullWidth: true))
                    } else {
                        Spacer(minLength: 0)
                    }

                    if item.status == .open {
                        DSIconButton(
                            systemImage: "pin",
                            label: item.isPinned ? "Unpin" : "Pin",
                            isActive: item.isPinned,
                            action: onTogglePin
                        )
                        if !item.isPinned {
                            DSIconButton(systemImage: "clock", label: "Snooze", isActive: item.isCurrentlySnoozed) {
                                withAnimation(DS.Motion.spring(reduceMotion)) { showSnoozePicker = true }
                            }
                        }
                    }

                    DSIconButton(
                        systemImage: item.status == .open ? "archivebox" : "arrow.uturn.backward",
                        label: item.status == .open ? "Archive" : "Restore",
                        action: onToggleArchive
                    )
                }
            }
        }
        .padding(.horizontal, DS.Space.md)
        .padding(.top, DS.Space.xs)
        .padding(.bottom, DS.Space.md)
    }

    private func pickSnooze(_ option: SnoozeOption) {
        guard pickedSnooze == nil else { return }
        haptics.fire(.snoozePicked)
        pickedSnooze = option
        Task {
            try? await Task.sleep(for: .milliseconds(220))
            onSnooze(option.minutes)
        }
    }

    // MARK: Drag down to dismiss

    private var dismissDrag: some Gesture {
        DragGesture(minimumDistance: 6)
            .onChanged { value in
                dragOffset = max(0, value.translation.height)
            }
            .onEnded { value in
                if value.translation.height > 80 || value.predictedEndTranslation.height > 220 {
                    onClose()
                    dragOffset = 0
                } else {
                    withAnimation(DS.Motion.spring(reduceMotion)) { dragOffset = 0 }
                }
            }
    }
}

/// Minimal Markdown: paragraphs with inline styles, and steps as a tight list.
struct MarkdownBlocksView: View {
    let source: String

    private enum Block: Hashable {
        case paragraph(String)
        case listItem(marker: String, text: String)
        case code(String)
        case gap
    }

    var body: some View {
        let blocks = Self.parse(source)
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(blocks.enumerated()), id: \.offset) { index, block in
                blockView(block)
                    .padding(.top, topPadding(index: index, blocks: blocks))
            }
        }
        .textSelection(.enabled)
    }

    @ViewBuilder
    private func blockView(_ block: Block) -> some View {
        switch block {
        case .paragraph(let text):
            inline(text)
                .fixedSize(horizontal: false, vertical: true)
        case .listItem(let marker, let text):
            HStack(alignment: .firstTextBaseline, spacing: DS.Space.sm) {
                Text(marker)
                    .font(DS.Font.mono)
                    .foregroundStyle(DS.Color.fg3)
                    .frame(minWidth: 12, alignment: .leading)
                inline(text)
                    .fixedSize(horizontal: false, vertical: true)
            }
        case .code(let text):
            ScrollView(.horizontal, showsIndicators: false) {
                Text(text)
                    .font(DS.Font.mono)
                    .foregroundStyle(DS.Color.fg1)
                    .fixedSize(horizontal: true, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, DS.Space.md)
            .padding(.vertical, DS.Space.md)
            .background(DS.Color.raised, in: DS.Radius.shape(DS.Radius.sm))
        case .gap:
            EmptyView()
        }
    }

    private func inline(_ text: String) -> Text {
        let attributed = (try? AttributedString(
            markdown: text,
            options: .init(interpretedSyntax: .inlineOnlyPreservingWhitespace)
        )) ?? AttributedString(text)
        return Text(attributed)
            .font(DS.Font.body)
            .foregroundStyle(DS.Color.fg2)
    }

    private func topPadding(index: Int, blocks: [Block]) -> CGFloat {
        guard index > 0 else { return 0 }
        if case .gap = blocks[index] { return 0 }
        if case .code = blocks[index] { return DS.Space.md }
        if case .code = blocks[index - 1] { return DS.Space.md }
        if case .listItem = blocks[index], case .listItem = blocks[index - 1] { return DS.Space.xs }
        if case .gap = blocks[index - 1] { return DS.Space.md }
        return DS.Space.sm
    }

    private static func parse(_ source: String) -> [Block] {
        var blocks: [Block] = []
        let lines = source.components(separatedBy: .newlines)
        var i = 0
        while i < lines.count {
            let line = lines[i].trimmingCharacters(in: .whitespaces)
            if line.hasPrefix("```") {
                var codeLines: [String] = []
                i += 1
                while i < lines.count && !lines[i].trimmingCharacters(in: .whitespaces).hasPrefix("```") {
                    codeLines.append(lines[i])
                    i += 1
                }
                i += 1
                let body = codeLines.joined(separator: "\n")
                if !body.isEmpty { blocks.append(.code(body)) }
                continue
            }
            if line.isEmpty {
                if let last = blocks.last, last != .gap { blocks.append(.gap) }
                i += 1
                continue
            }
            if let match = line.range(of: #"^[-*•]\s+"#, options: .regularExpression) {
                blocks.append(.listItem(marker: "•", text: String(line[match.upperBound...])))
            } else if let match = line.range(of: #"^\d+[.)]\s+"#, options: .regularExpression) {
                let marker = line[match].trimmingCharacters(in: .whitespaces)
                blocks.append(.listItem(marker: marker, text: String(line[match.upperBound...])))
            } else if let match = line.range(of: #"^#{1,6}\s+"#, options: .regularExpression) {
                blocks.append(.paragraph("**\(line[match.upperBound...])**"))
            } else {
                blocks.append(.paragraph(line))
            }
            i += 1
        }
        while blocks.last == .gap { blocks.removeLast() }
        return blocks
    }
}
