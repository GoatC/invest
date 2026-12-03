import SwiftUI

/// The screens this build draws natively (docs/prd/12-native-app.md, "Strangler inside the shell"); the router
/// draws one only when boot also lists it as switched on. Each phase adds its screens here.
enum NativeScreens {
    struct Unknown: Error { let id: String }

    static let built: Set<String> = []

    /// The screen for `id` from the server's model (`data` is the whole envelope, as ScreenCache keeps it).
    @MainActor
    static func view(for id: String, data: Data, context: NativeContext) throws -> AnyView {
        throw Unknown(id: id)
    }
}
