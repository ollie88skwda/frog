import ExpoModulesCore
import Vision
import PDFKit
import UIKit

// Reads text on this device only. Images go through Vision; PDFs use their text layer
// and fall back to rendering each page (max 12) and reading it. Returns each piece of text with its place on the page.
public class FrogOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FrogOcr")

    // Image file URI -> [{ text, confidence, x, y, h, page }]
    AsyncFunction("readImage") { (uri: String) -> [[String: Any]] in
      guard let url = URL(string: uri), let data = try? Data(contentsOf: url), let photo = UIImage(data: data), let img = photo.cgImage else {
        throw Exception(name: "FROG_OCR_DECODE", description: "That file could not be opened as an image.")
      }
      return try Self.recognize(img, orientation: Self.orientation(photo.imageOrientation))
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
        if let cg = img.cgImage { lines += try Self.recognize(cg, page: i) }
      }
      return ["text": "", "lines": lines]
    }
  }

  // A camera photo is stored sideways with a note saying which way is up; Vision needs that note.
  static func orientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    default: return .up
    }
  }

  // x, y and h are fractions of the page, y from the bottom, so JS can put a table row back together.
  static func recognize(_ image: CGImage, orientation: CGImagePropertyOrientation = .up, page: Int = 0) throws -> [[String: Any]] {
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.usesLanguageCorrection = false
    try VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:]).perform([req])
    return (req.results ?? []).compactMap { o in
      guard let c = o.topCandidates(1).first else { return nil }
      let b = o.boundingBox
      return ["text": c.string, "confidence": Double(c.confidence), "x": Double(b.minX), "y": Double(b.midY), "h": Double(b.height), "page": page]
    }
  }
}
