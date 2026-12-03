// swift-tools-version: 6.0
// The native app's logic without UI (docs/prd/12-native-app.md): the contract with the server, the
// router, the API client and the memory cache. Foundation only, so `swift test` runs on a Mac (and
// on Linux) without a simulator; the SwiftUI screens live in the app target (ios/Native).
import PackageDescription

let package = Package(
    name: "LongViewKit",
    platforms: [.iOS("26.0"), .macOS(.v14)],
    products: [.library(name: "LongViewCore", targets: ["LongViewCore"])],
    targets: [
        .target(name: "LongViewCore"),
        .testTarget(name: "LongViewCoreTests", dependencies: ["LongViewCore"], resources: [.copy("Fixtures")]),
    ],
    swiftLanguageModes: [.v5]
)
