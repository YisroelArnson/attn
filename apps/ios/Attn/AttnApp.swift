import SwiftUI

@main
struct AttnApp: App {
    @State private var store = AttnStore()

    var body: some Scene {
        WindowGroup {
            QueueView(store: store)
                .onOpenURL { url in
                    if store.applyPairingURL(url) {
                        Task { await store.refresh(force: true) }
                    }
                }
        }
    }
}
