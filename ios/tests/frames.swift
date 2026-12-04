#!/usr/bin/env swift
// Cuts a screen recording into one PNG per step, named by its millisecond (gate F3: the judge reads
// images, not video). AVAssetImageGenerator with zero tolerance, so a frame is the one at that time.
// Time zero is the first frame after the cover (the launch cover's ink; the video may start before it), so a web and a native recording line up from the cover lifting; `--from` sets it by hand.
//
//   swift ios/tests/frames.swift <video> <out-dir> [--every 0.1] [--from <seconds>] [--until <seconds>]
//   swift ios/tests/frames.swift --self-test
import AVFoundation
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

/// A 16 × 16 grey thumbnail of a frame.
func thumb(_ image: CGImage) -> [UInt8] {
    var pixels = [UInt8](repeating: 0, count: 256)
    pixels.withUnsafeMutableBytes { buffer in
        let context = CGContext(data: buffer.baseAddress, width: 16, height: 16, bitsPerComponent: 8, bytesPerRow: 16, space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)
        context?.interpolationQuality = .medium
        context?.draw(image, in: CGRect(x: 0, y: 0, width: 16, height: 16))
    }
    return pixels
}

/// The PNG names (milliseconds from the start) written for `video`.
func cut(video: URL, to folder: URL, every: Double, from: Double?, until: Double?) throws -> [String] {
    let asset = AVURLAsset(url: video)
    let generator = AVAssetImageGenerator(asset: asset)
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    generator.appliesPreferredTrackTransform = true
    let duration = asset.duration.seconds
    func frame(_ t: Double) throws -> CGImage { try generator.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil) }
    var start = from ?? 0
    if from == nil {
        // The launch cover is the ink ground (near black) with a small mark. The video may start on the home screen
        // and the app's opening animation, so the cover is found first, then its lifting: the first frame after it
        // that is no longer near black (the recording is of the light theme, whose page is mostly light).
        func isCover(_ pixels: [UInt8]) -> Bool { pixels.filter { $0 < 24 }.count >= 150 }
        var t = 0.0
        while t < duration, !isCover(thumb(try frame(t))) { t += 0.05 }
        guard t < duration else { throw CocoaError(.fileReadCorruptFile, userInfo: [NSLocalizedDescriptionKey: "the video never shows the launch cover: start recording before the app is launched, or pass --from"]) }
        while t < duration, isCover(thumb(try frame(t))) { t += 0.05 }
        guard t < duration else { throw CocoaError(.fileReadCorruptFile, userInfo: [NSLocalizedDescriptionKey: "the cover does not lift before the video ends: record longer (REC_SECONDS), or pass --from"]) }
        start = t
    }
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    var names: [String] = []
    var t = start
    while t <= min(until ?? duration, duration) - 0.001 {
        let ms = Int(((t - start) * 1000).rounded())
        let image = try frame(t)
        let file = folder.appendingPathComponent("\(ms).png")
        guard let destination = CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil) else { throw CocoaError(.fileWriteUnknown) }
        CGImageDestinationAddImage(destination, image, nil)
        guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
        names.append("\(ms).png")
        t += every
    }
    return names
}

/// A video at 10 fps: `lead` white frames (the home screen), `cover` black frames (the cover), then `tail` white.
func makeVideo(at url: URL, lead: Int, cover: Int, tail: Int = 15) throws {
    try? FileManager.default.removeItem(at: url)
    let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 64, AVVideoHeightKey: 64])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: 64, kCVPixelBufferHeightKey as String: 64])
    writer.add(input)
    writer.startWriting()
    writer.startSession(atSourceTime: .zero)
    for i in 0..<(lead + cover + tail) {
        var buffer: CVPixelBuffer?
        CVPixelBufferCreate(nil, 64, 64, kCVPixelFormatType_32BGRA, nil, &buffer)
        guard let buffer else { throw CocoaError(.fileWriteUnknown) }
        CVPixelBufferLockBaseAddress(buffer, [])
        memset(CVPixelBufferGetBaseAddress(buffer), i >= lead && i < lead + cover ? 0 : 255, CVPixelBufferGetDataSize(buffer))
        CVPixelBufferUnlockBaseAddress(buffer, [])
        while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.01) }
        adaptor.append(buffer, withPresentationTime: CMTime(value: Int64(i), timescale: 10))
    }
    input.markAsFinished()
    let done = DispatchSemaphore(value: 0)
    writer.finishWriting { done.signal() }
    done.wait()
    if writer.status != .completed { throw writer.error ?? CocoaError(.fileWriteUnknown) }
}

func selfTest() -> Bool {
    do {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("frames-selftest-\(getpid())")
        try? FileManager.default.removeItem(at: dir)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let video = dir.appendingPathComponent("v.mp4")
        try makeVideo(at: video, lead: 3, cover: 5)
        // From the cover lifting (the ninth frame, 0.8 s, after 3 of home screen): 15 frames, 0, 100 … 1400 ms.
        let lifted = try cut(video: video, to: dir.appendingPathComponent("a"), every: 0.1, from: nil, until: nil)
        let want = (0..<15).map { "\($0 * 100).png" }
        guard lifted == want else { print("FAIL from the cover: \(lifted)"); return false }
        // By hand: 0 to 1 s, every 0.25 s.
        let hand = try cut(video: video, to: dir.appendingPathComponent("b"), every: 0.25, from: 0, until: 1)
        guard hand == ["0.png", "250.png", "500.png", "750.png"] else { print("FAIL by hand: \(hand)"); return false }
        // A video that never shows the cover is refused, not cut from a wrong zero.
        let late = dir.appendingPathComponent("late.mp4")
        try makeVideo(at: late, lead: 3, cover: 0)
        guard (try? cut(video: late, to: dir.appendingPathComponent("c"), every: 0.1, from: nil, until: nil)) == nil else { print("FAIL a video without the cover was cut"); return false }
        // A video that ends on the cover is refused too.
        let stuck = dir.appendingPathComponent("stuck.mp4")
        try makeVideo(at: stuck, lead: 3, cover: 5, tail: 0)
        guard (try? cut(video: stuck, to: dir.appendingPathComponent("d"), every: 0.1, from: nil, until: nil)) == nil else { print("FAIL a video that ends on the cover was cut"); return false }
        print("frames self-test ok")
        return true
    } catch {
        print("FAIL \(error)")
        return false
    }
}

var arguments = Array(CommandLine.arguments.dropFirst())
if arguments == ["--self-test"] { exit(selfTest() ? 0 : 1) }
func option(_ name: String) -> Double? {
    guard let i = arguments.firstIndex(of: name), i + 1 < arguments.count else { return nil }
    let value = Double(arguments[i + 1])
    arguments.removeSubrange(i...i + 1)
    return value
}
let every = option("--every") ?? 0.1, from = option("--from"), until = option("--until")
guard arguments.count == 2, every > 0 else {
    print("usage: swift ios/tests/frames.swift <video> <out-dir> [--every 0.1] [--from <seconds>] [--until <seconds>] | --self-test")
    exit(1)
}
do {
    let names = try cut(video: URL(fileURLWithPath: arguments[0]), to: URL(fileURLWithPath: arguments[1]), every: every, from: from, until: until)
    print("\(names.count) frames in \(arguments[1])")
} catch {
    print("cannot cut \(arguments[0]): \(error)")
    exit(1)
}
