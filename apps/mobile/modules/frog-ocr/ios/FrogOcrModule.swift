import ExpoModulesCore
import Vision
import PDFKit
import UIKit

// Reads text on this device only. Images go through Vision; PDFs use their text layer
// and fall back to rendering each page (max 12) and reading it. Returns lines in reading order.
public class FrogOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FrogOcr")

    // Image file URI -> [{ text, confidence }]
    AsyncFunction("readImage") { (uri: String) -> [[String: Any]] in
      guard let url = URL(string: uri), let data = try? Data(contentsOf: url), let img = UIImage(data: data)?.cgImage else {
        throw Exception(name: "FROG_OCR_DECODE", description: "That file could not be opened as an image.")
      }
      return try Self.recognize(img)
    }

    // PDF file URI -> { text: String, lines: [...] } (lines only when the pages had to be read as images)
    AsyncFunction("readPdf") { (uri: String) -> [String: Any] in
      guard let url = URL(string: uri), let doc = PDFDocument(url: url) else {
        throw Exception(name: "FROG_OCR_PDF", description: "That PDF could not be opened.")
      }
      let pages = min(doc.pageCount, 12)
      var text = ""
      for i in 0..<pages { text += (doc.page(at: i)?.string ?? "") + "\n" }
      if text.filter({ !$0.isWhitespace }).count > 40 { return ["text": text, "lines": [[String: Any]]()] }
      var lines: [[String: Any]] = []
      for i in 0..<pages {
        guard let page = doc.page(at: i) else { continue }
        let box = page.bounds(for: .mediaBox)
        let scale = min(3.0, 2400.0 / max(box.width, box.height))
        let size = CGSize(width: box.width * scale, height: box.height * scale)
        let img = page.thumbnail(of: size, for: .mediaBox)
        if let cg = img.cgImage { lines += try Self.recognize(cg) }
      }
      return ["text": "", "lines": lines]
    }
  }

  static func recognize(_ image: CGImage) throws -> [[String: Any]] {
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([req])
    let obs = (req.results ?? []).sorted { a, b in
      // top-to-bottom (Vision origin is bottom-left), then left-to-right on the same row
      let ay = a.boundingBox.midY, by = b.boundingBox.midY
      if abs(ay - by) > 0.008 { return ay > by }
      return a.boundingBox.minX < b.boundingBox.minX
    }
    return obs.compactMap { o in
      guard let c = o.topCandidates(1).first else { return nil }
      return ["text": c.string, "confidence": Double(c.confidence)]
    }
  }
}
