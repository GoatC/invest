import LongViewCore
import SwiftUI

/// The screens this build draws natively (docs/prd/12-native-app.md, "Strangler inside the shell"); the router
/// draws one only when boot also lists it as switched on. Each phase adds its screens here.
enum NativeScreens {
    struct Unknown: Error { let id: String }

    static let built: Set<String> = ["dashboard"]

    /// The screen for `id` from the server's model (`data` is the whole envelope, as ScreenCache keeps it).
    @MainActor
    static func view(for id: String, data: Data, context: NativeContext) throws -> AnyView {
        switch id {
        case "dashboard":
            let envelope = try JSONDecoder().decode(ScreenEnvelope<LongViewCore.DashboardScreen>.self, from: data)
            switch envelope.body {
            case .dashboard(let model): return AnyView(DashboardScreen(body: model, footer: envelope.footer, context: context))
            case .problem(let problem): return AnyView(DashboardProblemScreen(problem: problem, footer: envelope.footer, context: context))
            }
        default:
            throw Unknown(id: id)
        }
    }
}
