import SwiftUI

struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AttnStore

    @AppStorage("density") private var density: RowDensity = .comfortable

    @State private var draftURL = ""
    @State private var draftToken = ""
    @State private var showScanner = false
    @FocusState private var focusedField: Field?

    private enum Field {
        case url
        case token
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: DS.Space.xxl) {
                    displayGroup
                    connectionGroup
                }
                .padding(.horizontal, DS.Space.gutter)
                .padding(.top, DS.Space.md)
                .padding(.bottom, DS.Space.xxxl)
            }
            .scrollIndicators(.hidden)
            .scrollDismissesKeyboard(.interactively)
            .background(DS.Color.canvas.ignoresSafeArea())
            .tint(DS.Color.fg1)
            .navigationBarTitleDisplayMode(.inline)
            .toolbarBackground(DS.Color.canvas, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cancel") { dismiss() }
                        .font(DS.Font.body)
                        .foregroundStyle(DS.Color.fg2)
                }
                ToolbarItem(placement: .principal) {
                    Text("Settings")
                        .font(DS.Font.title)
                        .tracking(DS.Tracking.title)
                        .foregroundStyle(DS.Color.fg1)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Save") { save() }
                        .font(DS.Font.bodyStrong)
                        .foregroundStyle(DS.Color.fg1)
                }
            }
        }
        .onAppear {
            draftURL = store.serverURL
            draftToken = store.ownerToken
        }
        .sheet(isPresented: $showScanner) {
            QRScannerView { url in
                if store.applyPairingURL(url) {
                    draftURL = store.serverURL
                    draftToken = store.ownerToken
                    Task { await store.refresh(force: true) }
                    dismiss()
                }
            }
        }
    }

    // MARK: - Groups (container fill, radius md)

    private var displayGroup: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Text("Display").dsLabel()
                .padding(.horizontal, DS.Space.xs)

            VStack(alignment: .leading, spacing: DS.Space.sm) {
                Text("Row density")
                    .font(DS.Font.body)
                    .foregroundStyle(DS.Color.fg1)
                DSSegmentedControl(
                    options: RowDensity.allCases.map { ($0, $0.label) },
                    selection: density,
                    onSelect: { density = $0 }
                )
            }
            .padding(DS.Space.lg)
            .background(DS.Color.container, in: DS.Radius.shape(DS.Radius.md))
        }
    }

    private var connectionGroup: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Text("Connection").dsLabel()
                .padding(.horizontal, DS.Space.xs)

            VStack(alignment: .leading, spacing: DS.Space.md) {
                field(title: "Server URL") {
                    TextField("", text: $draftURL, prompt: dsPrompt("https://attn.example.com"))
                        .keyboardType(.URL)
                        .textContentType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focusedField, equals: .url)
                        .submitLabel(.next)
                        .onSubmit { focusedField = .token }
                        .dsInput(isFocused: focusedField == .url)
                }

                field(title: "Owner token") {
                    SecureField("", text: $draftToken, prompt: dsPrompt("Paste ATTN_OWNER_TOKEN"))
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focusedField, equals: .token)
                        .submitLabel(.done)
                        .onSubmit { save() }
                        .dsInput(isFocused: focusedField == .token)
                }

                Divider()
                    .overlay(DS.Color.borderSubtle)
                    .padding(.vertical, DS.Space.xxs)

                Button {
                    showScanner = true
                } label: {
                    HStack(spacing: DS.Space.sm) {
                        Image(systemName: "qrcode.viewfinder")
                            .font(DS.Font.icon)
                            .foregroundStyle(DS.Color.fg2)
                        VStack(alignment: .leading, spacing: DS.Space.xxs) {
                            Text("Scan pairing QR code")
                                .font(DS.Font.bodyStrong)
                                .foregroundStyle(DS.Color.fg1)
                            Text("In web app: Settings → Pair iPhone")
                                .font(DS.Font.caption)
                                .foregroundStyle(DS.Color.fg3)
                        }
                        Spacer(minLength: 0)
                        Image(systemName: "chevron.right")
                            .font(DS.Font.caption.weight(.semibold))
                            .foregroundStyle(DS.Color.fg3)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
            .padding(DS.Space.lg)
            .background(DS.Color.container, in: DS.Radius.shape(DS.Radius.md))
        }
    }

    private func field<Content: View>(title: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: DS.Space.xs) {
            Text(title)
                .font(DS.Font.caption)
                .foregroundStyle(DS.Color.fg2)
            content()
        }
    }

    private func save() {
        store.serverURL = draftURL
        store.ownerToken = draftToken
        Task { await store.refresh(force: true) }
        dismiss()
    }
}
