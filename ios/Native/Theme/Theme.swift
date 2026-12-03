import SwiftUI
import UIKit

/// A colour with its light and dark values, as Generated/Tokens.swift writes them from app/globals.css
/// (docs/prd/12-native-app.md, gate F1). It follows the trait the shell sets from 帳號's appearance.
/// sRGB, as the web view draws CSS colours.
struct LVColor: Equatable, Sendable {
    let light: UInt32
    let lightAlpha: Double
    let dark: UInt32
    let darkAlpha: Double

    init(light: UInt32, lightAlpha: Double = 1, dark: UInt32, darkAlpha: Double = 1) {
        self.light = light
        self.lightAlpha = lightAlpha
        self.dark = dark
        self.darkAlpha = darkAlpha
    }

    var uiColor: UIColor {
        let light = light, lightAlpha = lightAlpha, dark = dark, darkAlpha = darkAlpha
        return UIColor { traits in
            traits.userInterfaceStyle == .dark ? Self.rgb(dark, darkAlpha) : Self.rgb(light, lightAlpha)
        }
    }

    var color: Color { Color(uiColor: uiColor) }

    private static func rgb(_ hex: UInt32, _ alpha: Double) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }
}

/// A class's line colour and the ink written on it (html[data-shell] [data-line], proposal C05).
struct LVLine: Equatable, Sendable {
    let line: LVColor
    let ink: LVColor
}

extension Direction {
    /// The convention a screen model names (`direction` in its body): Taiwan's red up unless chosen otherwise.
    init(_ name: String?) {
        self = name == "greenUp" ? .greenUp : .redUp
    }
}
