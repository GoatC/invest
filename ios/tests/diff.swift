#!/usr/bin/env swift
// Compares two screenshots of one screen taken in the same simulator, the web page and its native
// rewrite (docs/prd/12-native-app.md, gate F5). It splits them into 8 × 8 blocks, counts the blocks
// that differ, prints a JSON report and writes three images for the review that follows:
// diff.png (differing blocks in red over a dimmed a), blend.png (a and b half and half) and side.png (a | b).
//
//   swift ios/tests/diff.swift <a.png> <b.png> <out-dir> [--max 0.02]
//   swift ios/tests/diff.swift --self-test
//
// Exit 0 when the share of differing blocks is at most --max, 2 when it is above, 1 when an image
// cannot be read or the two differ in size.
import CoreGraphics
import Foundation
import ImageIO

enum Diff {
    static let block = 8
    /// A block differs when its pixels differ by more than this on average (of 255, over R, G and B):
    /// WebKit and SwiftUI antialias the same glyphs a little differently.
    static let tolerance = 8.0
    static let defaultMax = 0.02
    static let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
}

/// RGBA, 8 bits a channel, the top row first.
struct Bitmap {
    let width: Int
    let height: Int
    var pixels: [UInt8]

    init(width: Int, height: Int, pixels: [UInt8]) {
        self.width = width
        self.height = height
        self.pixels = pixels
    }

    init?(image: CGImage) {
        let width = image.width, height = image.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        let drawn = pixels.withUnsafeMutableBytes { buffer -> Bool in
            guard let context = CGContext(data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4, space: Diff.sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return false }
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard drawn else { return nil }
        self.init(width: width, height: height, pixels: pixels)
    }

    var image: CGImage? {
        guard let provider = CGDataProvider(data: Data(pixels) as CFData) else { return nil }
        return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: width * 4, space: Diff.sRGB, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}

/// A block's top-left corner and size in pixels, from the top of the image, and how much it differs.
struct Block {
    let x: Int, y: Int, width: Int, height: Int
    let delta: Double
}

struct Report {
    let width: Int
    let height: Int
    let blocks: Int
    let differing: [Block]
    var score: Double { blocks == 0 ? 0 : Double(differing.count) / Double(blocks) }
    var worst: [Block] { Array(differing.sorted { $0.delta > $1.delta }.prefix(10)) }
}

func compare(_ a: Bitmap, _ b: Bitmap) -> Report? {
    guard a.width == b.width, a.height == b.height, a.width > 0, a.height > 0 else { return nil }
    var blocks = 0
    var differing: [Block] = []
    for y in stride(from: 0, to: a.height, by: Diff.block) {
        for x in stride(from: 0, to: a.width, by: Diff.block) {
            let width = min(Diff.block, a.width - x), height = min(Diff.block, a.height - y)
            var sum = 0
            for row in y..<y + height {
                var i = (row * a.width + x) * 4
                for _ in 0..<width {
                    for channel in 0..<3 { sum += abs(Int(a.pixels[i + channel]) - Int(b.pixels[i + channel])) }
                    i += 4
                }
            }
            blocks += 1
            let delta = Double(sum) / Double(width * height * 3)
            if delta > Diff.tolerance { differing.append(Block(x: x, y: y, width: width, height: height, delta: delta)) }
        }
    }
    return Report(width: a.width, height: a.height, blocks: blocks, differing: differing)
}

func canvas(_ width: Int, _ height: Int) -> CGContext? {
    CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: Diff.sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
}

func readPNG(_ url: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
    return CGImageSourceCreateImageAtIndex(source, 0, nil)
}

func writePNG(_ image: CGImage?, to url: URL) -> Bool {
    guard let image, let destination = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil) else { return false }
    CGImageDestinationAddImage(destination, image, nil)
    return CGImageDestinationFinalize(destination)
}

func writeImages(_ a: CGImage, _ b: CGImage, _ report: Report, to directory: URL) -> Bool {
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    let width = report.width, height = report.height
    let whole = CGRect(x: 0, y: 0, width: width, height: height)
    guard let diff = canvas(width, height), let blend = canvas(width, height), let side = canvas(width * 2, height) else { return false }
    diff.setFillColor(CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1))
    diff.fill(whole)
    diff.setAlpha(0.35)
    diff.draw(a, in: whole)
    diff.setAlpha(1)
    diff.setFillColor(CGColor(srgbRed: 1, green: 0, blue: 0, alpha: 0.75))
    // Core Graphics counts y from the bottom; the blocks count it from the top.
    for block in report.differing { diff.fill(CGRect(x: block.x, y: height - block.y - block.height, width: block.width, height: block.height)) }
    blend.draw(a, in: whole)
    blend.setAlpha(0.5)
    blend.draw(b, in: whole)
    side.draw(a, in: whole)
    side.draw(b, in: whole.offsetBy(dx: CGFloat(width), dy: 0))
    return writePNG(diff.makeImage(), to: directory.appendingPathComponent("diff.png"))
        && writePNG(blend.makeImage(), to: directory.appendingPathComponent("blend.png"))
        && writePNG(side.makeImage(), to: directory.appendingPathComponent("side.png"))
}

func json(_ report: Report, threshold: Double) -> String {
    let rounded = { (value: Double, places: Double) in (value * places).rounded() / places }
    let object: [String: Any] = [
        "width": report.width,
        "height": report.height,
        "blocks": report.blocks,
        "differing": report.differing.count,
        "score": rounded(report.score, 10_000),
        "max": threshold,
        "pass": report.score <= threshold,
        "worst": report.worst.map { ["x": $0.x, "y": $0.y, "delta": rounded($0.delta, 10)] as [String: Any] },
    ]
    let data = try! JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys])
    return String(decoding: data, as: UTF8.self)
}

func selfTest() -> Bool {
    var failures: [String] = []
    func check(_ condition: Bool, _ what: String) { if !condition { failures.append(what) } }
    // Not square, so a swapped x and y shows.
    let width = 64, height = 48
    var pixels = [UInt8](repeating: 255, count: width * height * 4)
    for y in 0..<height {
        for x in 0..<width {
            let i = (y * width + x) * 4
            pixels[i] = UInt8(x * 3)
            pixels[i + 1] = UInt8(y * 4)
            pixels[i + 2] = 128
        }
    }
    let a = Bitmap(width: width, height: height, pixels: pixels)
    var changed = a
    for y in 24..<32 {
        for x in 16..<24 {
            let i = (y * width + x) * 4
            changed.pixels[i] = 255
            changed.pixels[i + 1] = 0
            changed.pixels[i + 2] = 0
        }
    }
    var faint = a
    for i in stride(from: 0, to: faint.pixels.count, by: 4) { faint.pixels[i] = UInt8(min(255, Int(faint.pixels[i]) + 2)) }

    let same = compare(a, a)
    check(same?.differing.count == 0 && same?.score == 0, "identical images score 0")
    check(same?.blocks == 48, "a 64 × 48 image is 48 blocks")
    let one = compare(a, changed)
    check(one?.differing.count == 1, "one changed block is one differing block")
    check(one?.worst.first.map { [$0.x, $0.y] } == [16, 24], "the changed block is at x 16, y 24 from the top")
    check(compare(a, faint)?.differing.count == 0, "a faint change everywhere is within the tolerance")
    check(compare(a, Bitmap(width: width, height: height - 1, pixels: [UInt8](repeating: 0, count: width * (height - 1) * 4))) == nil, "images of different sizes do not compare")

    let directory = FileManager.default.temporaryDirectory.appendingPathComponent("diff-self-test-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: directory) }
    if let one, let imageA = a.image, let imageB = changed.image, writeImages(imageA, imageB, one, to: directory) {
        let diff = readPNG(directory.appendingPathComponent("diff.png")).flatMap(Bitmap.init(image:))
        let side = readPNG(directory.appendingPathComponent("side.png"))
        let blend = readPNG(directory.appendingPathComponent("blend.png"))
        check(diff?.width == width && diff?.height == height, "diff.png is as big as the screenshots")
        let red = { (x: Int, y: Int) -> Bool in
            guard let diff else { return false }
            let i = (y * width + x) * 4
            return diff.pixels[i] > 180 && diff.pixels[i + 1] < 100
        }
        check(red(20, 28), "diff.png marks the changed block in red, the right way up")
        check(!red(4, 4) && !red(20, 4), "diff.png leaves the other blocks unmarked")
        check(side?.width == width * 2 && side?.height == height, "side.png holds both side by side")
        check(blend?.width == width && blend?.height == height, "blend.png is as big as the screenshots")
    } else {
        failures.append("the three images could not be written")
    }
    for failure in failures { FileHandle.standardError.write(Data("self-test failed: \(failure)\n".utf8)) }
    if failures.isEmpty { print("diff.swift self-test: ok") }
    return failures.isEmpty
}

let arguments = Array(CommandLine.arguments.dropFirst())
if arguments == ["--self-test"] { exit(selfTest() ? 0 : 1) }
var threshold = Diff.defaultMax
var paths: [String] = []
var index = 0
while index < arguments.count {
    if arguments[index] == "--max", index + 1 < arguments.count, let value = Double(arguments[index + 1]) {
        threshold = value
        index += 2
    } else {
        paths.append(arguments[index])
        index += 1
    }
}
guard paths.count == 3 else {
    FileHandle.standardError.write(Data("usage: swift ios/tests/diff.swift <a.png> <b.png> <out-dir> [--max 0.02] | --self-test\n".utf8))
    exit(1)
}
guard let imageA = readPNG(URL(fileURLWithPath: paths[0])), let imageB = readPNG(URL(fileURLWithPath: paths[1])),
      let a = Bitmap(image: imageA), let b = Bitmap(image: imageB) else {
    FileHandle.standardError.write(Data("cannot read \(paths[0]) or \(paths[1])\n".utf8))
    exit(1)
}
guard let report = compare(a, b) else {
    FileHandle.standardError.write(Data("the screenshots differ in size: \(a.width)×\(a.height) and \(b.width)×\(b.height)\n".utf8))
    exit(1)
}
guard writeImages(imageA, imageB, report, to: URL(fileURLWithPath: paths[2])) else {
    FileHandle.standardError.write(Data("cannot write the images to \(paths[2])\n".utf8))
    exit(1)
}
print(json(report, threshold: threshold))
exit(report.score <= threshold ? 0 : 2)
