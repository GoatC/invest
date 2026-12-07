import SwiftUI

/// A run the page never breaks (a figure, a date: `white-space: nowrap`, or digits that cannot split) kept on one line inside a column too narrow for it
/// (D14 of the phase plan: the page lets it run past the edge, a native screen keeps it inside). It is scaled down just enough to fit, from its left edge,
/// and never when it fits already: at the default size its size is the page's. The scaled box is the layout's, so what follows moves up with it.
struct FitLine<Content: View>: View {
    @ViewBuilder let content: Content
    @State private var ideal = CGSize.zero
    @State private var available: CGFloat = 0

    private var scale: CGFloat { ideal.width > 0 && available > 0 ? min(1, available / ideal.width) : 1 }

    var body: some View {
        content
            .fixedSize()
            .background(GeometryReader { box in Color.clear.preference(key: IdealSizeKey.self, value: box.size) })
            .onPreferenceChange(IdealSizeKey.self) { ideal = $0 }
            .scaleEffect(scale, anchor: .topLeading)
            .frame(width: ideal == .zero ? nil : ideal.width * scale, height: ideal == .zero ? nil : ideal.height * scale, alignment: .topLeading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(GeometryReader { box in Color.clear.preference(key: AvailableWidthKey.self, value: box.size.width) })
            .onPreferenceChange(AvailableWidthKey.self) { available = $0 }
    }
}

private struct IdealSizeKey: PreferenceKey {
    static let defaultValue = CGSize.zero
    static func reduce(value: inout CGSize, nextValue: () -> CGSize) { value = nextValue() }
}

private struct AvailableWidthKey: PreferenceKey {
    static let defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}
