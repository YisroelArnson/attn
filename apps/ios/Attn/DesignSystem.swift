import SwiftUI
import UIKit

/// "Graphite" design system. Token names match the web CSS custom properties (see docs/DESIGN.md).
enum DS {
    // MARK: Color

    enum Color {
        static let canvas = dynamic(light: 0xFFFFFF, dark: 0x0E0E10)
        static let container = dynamic(light: 0xF5F7FA, dark: 0x1A1A1D)
        static let control = dynamic(light: 0xECEFF3, dark: 0x232327)
        static let hover = dynamic(light: 0xF3F5F8, dark: 0x1F1F22)
        /// Anything nested inside a `container` panel: inputs, code blocks, segmented thumb.
        static let raised = dynamic(light: 0xFFFFFF, dark: 0x2C2C31)
        static let borderSubtle = dynamic(light: 0xE8E8EB, dark: 0x26262A)
        static let borderStrong = dynamic(light: 0xD4D4D8, dark: 0x3A3A3F)
        static let fg1 = dynamic(light: 0x18181B, dark: 0xEDEDEF)
        static let fg2 = dynamic(light: 0x63636B, dark: 0xA0A0A8)
        static let fg3 = dynamic(light: 0x9B9BA3, dark: 0x6B6B73)
        static let accent = dynamic(light: 0x18181B, dark: 0xEDEDEF)
        static let onAccent = dynamic(light: 0xFFFFFF, dark: 0x0E0E10)
        static let danger = dynamic(light: 0xD92D20, dark: 0xF2555A)

        /// Native swipe-action fills. iOS always draws white glyphs on these, so both stay dark enough in dark mode.
        static let swipePrimary = dynamic(light: 0x18181B, dark: 0x3F3F46)
        static let swipeSecondary = dynamic(light: 0x8A8A93, dark: 0x2A2A2F)

        /// `accent` at 35% (light) / 40% (dark).
        static let ring = dynamic(light: 0x18181B, dark: 0xEDEDEF, lightAlpha: 0.35, darkAlpha: 0.40)
        /// Black at 25% (light) / 50% (dark), behind sheets and the peek.
        static let scrim = dynamic(light: 0x000000, dark: 0x000000, lightAlpha: 0.25, darkAlpha: 0.50)

        private static func dynamic(
            light: UInt32,
            dark: UInt32,
            lightAlpha: CGFloat = 1,
            darkAlpha: CGFloat = 1
        ) -> SwiftUI.Color {
            SwiftUI.Color(uiColor: UIColor { traits in
                traits.userInterfaceStyle == .dark
                    ? UIColor(hex: dark, alpha: darkAlpha)
                    : UIColor(hex: light, alpha: lightAlpha)
            })
        }
    }

    // MARK: Typography (Dynamic Type text styles)

    enum Font {
        /// Screen titles ("Agents").
        static let title = SwiftUI.Font.title3.weight(.semibold)
        /// Sheet titles, section headers in dialogs.
        static let heading = SwiftUI.Font.headline
        /// Item headline, paragraphs.
        static let body = SwiftUI.Font.callout
        /// Peek header agent name, strong labels.
        static let bodyStrong = SwiftUI.Font.callout.weight(.semibold)
        /// Context line, helper text.
        static let caption = SwiftUI.Font.footnote
        /// Section labels (use `.dsLabel()` for tracking + uppercase).
        static let label = SwiftUI.Font.caption2.weight(.medium)
        /// Times, IDs, keys, durations.
        static let mono = SwiftUI.Font.caption.monospaced()
        /// Row time slot: `mono` at 11/16.
        static let time = SwiftUI.Font.caption.monospaced()
        /// Button labels and toast messages: `bodyStrong` at 13pt.
        static let control = SwiftUI.Font.footnote.weight(.semibold)
        /// Wordmark `attn`: 16, semibold.
        static let wordmark = SwiftUI.Font.callout.weight(.semibold)
        /// UI icons (16–18pt).
        static let icon = SwiftUI.Font.body
        /// Toast icon (15pt).
        static let toastIcon = SwiftUI.Font.subheadline
    }

    enum Tracking {
        static let title: CGFloat = -0.4      // −0.02em at 20
        static let wordmark: CGFloat = -0.32  // −0.02em at 16
        static let label: CGFloat = 0.66      // +0.06em at 11
    }

    // MARK: Spacing

    enum Space {
        static let xxs: CGFloat = 2
        static let xs: CGFloat = 4
        static let sm: CGFloat = 8
        static let md: CGFloat = 12
        static let lg: CGFloat = 16
        static let xl: CGFloat = 20
        static let xxl: CGFloat = 24
        static let xxxl: CGFloat = 32

        /// Screen side gutter (phone).
        static let gutter: CGFloat = 16
        /// Rows inset from the gutter so the press fill doesn't touch the edge.
        static let rowInset: CGFloat = 4
        static let rowVertical: CGFloat = 8
        static let rowVerticalCompact: CGFloat = 11
        static let rowHorizontal: CGFloat = 12
        static let groupGap: CGFloat = 16
        static let sectionGap: CGFloat = 32
    }

    // MARK: Radius (always `.continuous`)

    enum Radius {
        static let xs: CGFloat = 8
        static let sm: CGFloat = 12
        static let md: CGFloat = 16
        static let lg: CGFloat = 22

        static func shape(_ radius: CGFloat) -> RoundedRectangle {
            RoundedRectangle(cornerRadius: radius, style: .continuous)
        }
    }

    // MARK: Motion

    enum Motion {
        /// Hover, press, color changes. Never springs.
        static let fast: Animation = .snappy(duration: 0.14)
        /// Row insert/remove, swipe settle, density switch, group gap closing.
        static let spring: Animation = .spring(response: 0.35, dampingFraction: 0.78)
        /// Peek / sheets / toasts in.
        static let sheet: Animation = .spring(response: 0.4, dampingFraction: 0.82)
        /// Anything leaving. Exits never overshoot.
        static let exit: Animation = .easeIn(duration: 0.18)
        /// Reduce Motion: opacity cross-fades only.
        static let reduced: Animation = .easeInOut(duration: 0.15)

        static func fast(_ reduceMotion: Bool) -> Animation { reduceMotion ? reduced : fast }
        static func spring(_ reduceMotion: Bool) -> Animation { reduceMotion ? reduced : spring }
        static func sheet(_ reduceMotion: Bool) -> Animation { reduceMotion ? reduced : sheet }
        static func exit(_ reduceMotion: Bool) -> Animation { reduceMotion ? reduced : exit }
    }
}

private extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat) {
        self.init(
            red: CGFloat((hex >> 16) & 0xFF) / 255,
            green: CGFloat((hex >> 8) & 0xFF) / 255,
            blue: CGFloat(hex & 0xFF) / 255,
            alpha: alpha
        )
    }
}

// MARK: - Haptics ("rich")

@MainActor
@Observable
final class Haptics {
    enum Kind: Equatable {
        case peekOpened
        case swipeThreshold
        case archived
        case snoozePicked
        case snoozeCommitted
        case pinToggled
        case undo
        case error
        case arrival

        var feedback: SensoryFeedback {
            switch self {
            case .peekOpened: .impact(weight: .medium)
            case .swipeThreshold, .snoozePicked: .selection
            case .archived: .impact(flexibility: .soft, intensity: 0.7)
            case .snoozeCommitted: .impact(flexibility: .soft)
            case .pinToggled, .undo: .impact(weight: .light)
            case .error: .error
            case .arrival: .impact(flexibility: .soft, intensity: 0.5)
            }
        }
    }

    struct Pulse: Equatable {
        let id: Int
        let kind: Kind
    }

    private(set) var pulse = Pulse(id: 0, kind: .undo)

    func fire(_ kind: Kind) {
        pulse = Pulse(id: pulse.id + 1, kind: kind)
    }
}

extension View {
    /// Plays the store's haptic pulses. Attach once, near the root.
    func dsHaptics(_ haptics: Haptics) -> some View {
        sensoryFeedback(trigger: haptics.pulse) { _, new in
            new.id == 0 ? nil : new.kind.feedback
        }
    }
}

// MARK: - Text helpers

extension View {
    /// Section label: `label` role, uppercase, tracked, `fg3`.
    func dsLabel() -> some View {
        self
            .font(DS.Font.label)
            .tracking(DS.Tracking.label)
            .textCase(.uppercase)
            .foregroundStyle(DS.Color.fg3)
    }
}

// MARK: - Buttons

enum DSButtonVariant {
    case primary
    case secondary
    case ghost
}

/// Visual height 34, 44pt hit target, radius `sm`, `bodyStrong` 13pt label.
struct DSButtonStyle: ButtonStyle {
    var variant: DSButtonVariant = .primary
    var fullWidth = false

    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(DS.Font.control)
            .lineLimit(1)
            .foregroundStyle(foreground)
            .padding(.horizontal, DS.Space.md)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: 44)
            .background {
                background(pressed: configuration.isPressed)
                    .padding(.vertical, 5)
            }
            .contentShape(Rectangle())
            .animation(DS.Motion.fast, value: configuration.isPressed)
    }

    private var foreground: Color {
        guard isEnabled else { return DS.Color.fg3 }
        switch variant {
        case .primary: return DS.Color.onAccent
        case .secondary: return DS.Color.fg1
        case .ghost: return DS.Color.fg2
        }
    }

    @ViewBuilder
    private func background(pressed: Bool) -> some View {
        let shape = DS.Radius.shape(DS.Radius.sm)
        if !isEnabled {
            shape.fill(DS.Color.container)
        } else {
            switch variant {
            case .primary:
                shape.fill(DS.Color.accent).opacity(pressed ? 0.85 : 1)
            case .secondary:
                shape.fill(pressed ? DS.Color.hover : DS.Color.canvas)
                    .overlay(shape.strokeBorder(DS.Color.borderStrong, lineWidth: 1))
            case .ghost:
                shape.fill(pressed ? DS.Color.hover : .clear)
            }
        }
    }
}

/// Ghost icon button: 44pt hit target, 18pt glyph in `fg2` (or `fg1` when active).
struct DSIconButton: View {
    let systemImage: String
    let label: String
    var isActive = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(DS.Font.icon)
                .foregroundStyle(isActive ? DS.Color.fg1 : DS.Color.fg2)
                .frame(width: 44, height: 44)
        }
        .buttonStyle(DSIconPressStyle())
        .accessibilityLabel(label)
    }
}

private struct DSIconPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background {
                DS.Radius.shape(DS.Radius.sm)
                    .fill(configuration.isPressed ? DS.Color.hover : .clear)
                    .padding(5)
            }
            .contentShape(Rectangle())
            .animation(DS.Motion.fast, value: configuration.isPressed)
    }
}

/// Destructive: no fill, `danger` text, confirm on second tap.
struct DSDestructiveButton: View {
    let title: String
    var confirmTitle: String?
    let action: () -> Void

    @State private var armed = false
    @State private var disarmTask: Task<Void, Never>?

    var body: some View {
        Button {
            if armed {
                disarmTask?.cancel()
                armed = false
                action()
            } else {
                armed = true
                disarmTask?.cancel()
                disarmTask = Task {
                    try? await Task.sleep(for: .seconds(3))
                    if !Task.isCancelled { armed = false }
                }
            }
        } label: {
            Text(armed ? (confirmTitle ?? "Tap again to \(title.lowercased())") : title)
                .font(DS.Font.control)
                .foregroundStyle(armed ? DS.Color.danger : DS.Color.fg3)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .animation(DS.Motion.fast, value: armed)
    }
}

// MARK: - Segmented control

/// Track `control`, radius `sm`, 2pt inset. Thumb `canvas`, radius `xs`. Labels `mono` 12, `fg2` → `fg1`.
struct DSSegmentedControl<Value: Hashable>: View {
    let options: [(value: Value, label: String)]
    let selection: Value?
    let onSelect: (Value) -> Void

    @Namespace private var thumb
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.value) { option in
                let isSelected = option.value == selection
                Button {
                    onSelect(option.value)
                } label: {
                    Text(option.label)
                        .font(DS.Font.caption.weight(.medium))
                        .foregroundStyle(isSelected ? DS.Color.fg1 : DS.Color.fg2)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, minHeight: 30)
                        .background {
                            if isSelected {
                                DS.Radius.shape(DS.Radius.xs)
                                    .fill(DS.Color.raised)
                                    .matchedGeometryEffect(id: "thumb", in: thumb)
                            }
                        }
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
            }
        }
        .padding(DS.Space.xxs)
        .background(DS.Color.control, in: DS.Radius.shape(DS.Radius.sm))
        .animation(DS.Motion.spring(reduceMotion), value: selection)
    }
}

// MARK: - Input

/// Height 34, radius `sm`, 1px `borderStrong`, focus = `ring`.
struct DSInputModifier: ViewModifier {
    let isFocused: Bool

    func body(content: Content) -> some View {
        content
            .font(DS.Font.body)
            .foregroundStyle(DS.Color.fg1)
            .tint(DS.Color.fg1)
            .padding(.horizontal, DS.Space.md)
            .frame(minHeight: 34)
            .background(DS.Color.raised, in: DS.Radius.shape(DS.Radius.sm))
            .overlay {
                DS.Radius.shape(DS.Radius.sm)
                    .strokeBorder(DS.Color.borderStrong, lineWidth: 1)
            }
            .overlay {
                if isFocused {
                    DS.Radius.shape(DS.Radius.sm + 4)
                        .strokeBorder(DS.Color.ring, lineWidth: 2)
                        .padding(-4)
                }
            }
            .animation(DS.Motion.fast, value: isFocused)
    }
}

extension View {
    func dsInput(isFocused: Bool) -> some View {
        modifier(DSInputModifier(isFocused: isFocused))
    }
}

/// Placeholder (prompt) text in `fg3` for a TextField/SecureField.
func dsPrompt(_ text: String) -> Text {
    Text(text).foregroundStyle(DS.Color.fg3)
}

// MARK: - Toast

struct DSToastView: View {
    let toast: AttnToast
    let onAction: () -> Void
    let onDismiss: () -> Void

    var body: some View {
        HStack(spacing: DS.Space.sm) {
            Image(systemName: toast.systemImage)
                .font(DS.Font.toastIcon)
                .foregroundStyle(toast.isError ? DS.Color.danger : DS.Color.fg1)

            Text(toast.message)
                .font(DS.Font.control)
                .foregroundStyle(DS.Color.fg1)
                .lineLimit(2)

            if let actionLabel = toast.actionLabel {
                Button(action: onAction) {
                    Text(actionLabel)
                        .font(DS.Font.control)
                        .foregroundStyle(DS.Color.fg2)
                        .padding(.horizontal, DS.Space.xs)
                        .frame(minHeight: 32)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }

            if toast.isError {
                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(DS.Font.caption)
                        .foregroundStyle(DS.Color.fg3)
                        .frame(width: 28, height: 32)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Dismiss")
            }
        }
        .padding(.leading, DS.Space.lg)
        .padding(.trailing, toast.actionLabel == nil && !toast.isError ? DS.Space.lg : DS.Space.sm)
        .padding(.vertical, DS.Space.xs)
        .frame(minHeight: 40)
        .dsGlass(in: Capsule(style: .continuous), fallback: DS.Color.container)
        .gesture(
            DragGesture(minimumDistance: 8).onEnded { value in
                if value.translation.height < -12 { onDismiss() }
            }
        )
        .accessibilityElement(children: .combine)
    }
}


// MARK: - Liquid Glass

extension View {
    /// Liquid Glass on iOS 26+, a flat `fallback` fill on older systems.
    @ViewBuilder
    func dsGlass<S: Shape>(in shape: S, fallback: SwiftUI.Color, interactive: Bool = false) -> some View {
        if #available(iOS 26.0, *) {
            self.glassEffect(interactive ? .regular.interactive() : .regular, in: shape)
        } else {
            self.background(fallback, in: shape)
        }
    }
}
