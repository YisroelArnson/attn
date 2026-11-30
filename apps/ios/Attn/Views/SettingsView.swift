import SwiftUI

struct SettingsView: View {
    @Environment(\.dismiss) private var dismiss
    @Bindable var store: AttnStore

    @State private var draftURL = ""
    @State private var draftToken = ""
    @State private var showScanner = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Button {
                        showScanner = true
                    } label: {
                        Label("Scan Pairing QR Code", systemImage: "qrcode.viewfinder")
                    }
                } footer: {
                    Text("Open Connect in the attn web app to display a pairing QR code.")
                }

                Section("Server") {
                    TextField("https://attn.example.com", text: $draftURL)
                        .keyboardType(.URL)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()

                    SecureField("Owner Token (optional locally)", text: $draftToken)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Save") {
                        store.serverURL = draftURL
                        store.ownerToken = draftToken
                        Task { await store.refresh(force: true) }
                        dismiss()
                    }
                    .fontWeight(.semibold)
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
    }
}
