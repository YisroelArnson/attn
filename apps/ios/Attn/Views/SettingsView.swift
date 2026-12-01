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
        VStack(spacing: 0) {
            header

            ScrollView {
                VStack(alignment: .leading, spacing: DS.Space.sectionGap) {
                    pairingGroup
                    serverGroup
                    displayGroup
                }
                .padding(.horizontal, DS.Space.gutter)
                .padding(.top, DS.Space.sm)
                .padding(.bottom, DS.Space.xxxl)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .background(DS.Color.canvas.ignoresSafeArea())
        .tint(DS.Color.fg1)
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

    private var header: some View {
        ZStack {
            Text("Settings")
                .font(DS.Font.heading)
                .foregroundStyle(DS.Color.fg1)

            HStack {
                Button("Cancel") { dismiss() }
                    .buttonStyle(DSButtonStyle(variant: .ghost))
                Spacer()
                Button("Save") { save() }
                    .buttonStyle(DSButtonStyle(variant: .primary))
            }
        }
        .padding(.horizontal, DS.Space.md)
        .padding(.top, DS.Space.md)
        .padding(.bottom, DS.Space.xs)
    }

    // MARK: Groups (container fill, radius md)

    private var pairingGroup: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Button {
                showScanner = true
            } label: {
                Label("Scan pairing QR code", systemImage: "qrcode.viewfinder")
            }
            .buttonStyle(DSButtonStyle(variant: .secondary, fullWidth: true))

            Text("Open Settings → Pair iPhone in the attn web app to show a pairing QR code.")
                .font(DS.Font.caption)
                .foregroundStyle(DS.Color.fg2)
                .padding(.horizontal, DS.Space.xs)
        }
    }

    private var serverGroup: some View {
        VStack(alignment: .leading, spacing: DS.Space.sm) {
            Text("Server").dsLabel()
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
                    SecureField("", text: $draftToken, prompt: dsPrompt("Optional for a local server"))
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focusedField, equals: .token)
                        .submitLabel(.done)
                        .onSubmit { save() }
                        .dsInput(isFocused: focusedField == .token)
                }
            }
            .padding(DS.Space.lg)
            .background(DS.Color.container, in: DS.Radius.shape(DS.Radius.md))
        }
    }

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
