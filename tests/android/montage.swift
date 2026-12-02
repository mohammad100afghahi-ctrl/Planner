import AppKit
// montage out.png scale img1 img2 ...
let a = CommandLine.arguments
let scale = Double(a[2])!
let imgs = a[3...].map { NSImage(contentsOfFile: $0)! }
let w = imgs[0].size.width * scale, h = imgs[0].size.height * scale
let out = NSImage(size: NSSize(width: w * Double(imgs.count) + Double(imgs.count - 1) * 6, height: h))
out.lockFocus()
NSColor.red.setFill(); NSRect(origin: .zero, size: out.size).fill()
for (i, im) in imgs.enumerated() { im.draw(in: NSRect(x: Double(i) * (w + 6), y: 0, width: w, height: h)) }
out.unlockFocus()
let rep = NSBitmapImageRep(data: out.tiffRepresentation!)!
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[1]))
