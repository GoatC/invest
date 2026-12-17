import Foundation
import CoreGraphics
import ImageIO
// Checks the native frames (frames-N.json, LookFrames.swift) against a screenshot of the same screen, from fidelity.sh act (`dump` copies frames-N.json):
//   swift ios/tests/inkframes.swift <frames.json> <screenshot.png> <scroll> [kinds, default text]
// For each text/head frame wholly inside the visible area (y 125...750 on screen), the
// ink's first and last row against the frame's top and bottom (pt): "top" = ink top - frame top, "bot" = frame bottom - ink bottom.
let a = CommandLine.arguments
let json = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: a[1]))) as! [String: Any]
let frames = json["frames"] as! [[String: Any]]
let scroll = Double(a[3])!
let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, nil)!
let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let w = img.width, h = img.height
var d = [UInt8](repeating: 0, count: w*h*4)
let c = CGContext(data: &d, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w*4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
c.draw(img, in: CGRect(x: 0, y: 0, width: w, height: h))
let s = Double(w)/402.0
func lum(_ x: Int, _ y: Int) -> Int { let i = (y*w+x)*4; return (Int(d[i])*3 + Int(d[i+1])*6 + Int(d[i+2])) / 10 }
let kinds = Set((a.count > 4 ? a[4] : "text").split(separator: ",").map(String.init))
var shown = 0
for f in frames where kinds.contains(f["kind"] as! String) {
  let fx = (f["x"] as! NSNumber).doubleValue, fy = (f["y"] as! NSNumber).doubleValue - scroll, fw = (f["w"] as! NSNumber).doubleValue, fh = (f["h"] as! NSNumber).doubleValue
  if fy < 125 || fy + fh > 750 || fh > 400 || fw < 20 { continue }
  // background = the pixel just left of the box
  let bgx = max(0, Int((fx - 2) * s)); let bg = lum(bgx, Int((fy + fh/2) * s))
  var top = -1, bot = -1
  let y0 = max(0, Int((fy - 12) * s)), y1 = min(h - 1, Int((fy + fh + 12) * s))
  for y in y0...y1 {
    var hit = false
    for x in stride(from: Int(fx * s), to: min(w - 1, Int((fx + fw) * s)), by: 1) { if abs(lum(x, y) - bg) > 70 { hit = true; break } }
    if hit { if top < 0 { top = y }; bot = y }
  }
  if top < 0 { print(String(format: "%@ y=%.1f h=%.1f: no ink", f["kind"] as! String, fy, fh)); continue }
  let it = Double(top)/s, ib = Double(bot + 1)/s
  print(String(format: "%@ frame y %.1f-%.1f (doc %.1f)  ink %.1f-%.1f  top %+.1f  bot %+.1f", f["kind"] as! String, fy, fy+fh, fy+scroll, it, ib, it - fy, fy + fh - ib))
  shown += 1
}
print("blocks:", shown)
