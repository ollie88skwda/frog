import Foundation

/// Process-wide wiring of the Rust engine singleton (M7). The Expo module and App Intents
/// (WP11) both call `FrogEngineHost.boot(...)`; Rust holds one `OnceLock` engine, so they share
/// one connection/mutex. Intents running with the JS runtime absent get the same engine.
public final class FrogEngineHost {
  public static let shared = FrogEngineHost()
  private let lock = NSLock()
  private var wired = false
  /// Set by the Expo module while JS is alive; nil in an intent-only process.
  public var onEvent: ((String, String) -> Void)?

  private final class Listener: EngineListener {
    weak var host: FrogEngineHost?
    func onEvent(event: String, payloadJson: String) { host?.onEvent?(event, payloadJson) }
  }
  private let listener = Listener()

  public static var dbDir: String {
    // App Group container so intents and the app agree; falls back to Application Support.
    if let g = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.olivernguyen.frog") {
      return g.path
    }
    let d = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
    return d.path
  }

  public func wire() {
    lock.lock(); defer { lock.unlock() }
    if wired { return }
    wired = true
    listener.host = self
    engineSetTransport(t: URLSessionTransport())
    engineSetListener(l: listener)
    if let url = Bundle.main.object(forInfoDictionaryKey: "FrogConvexURL") as? String, !url.isEmpty {
      engineSetServerUrl(url: url)
    }
  }

  /// Synchronous, idempotent. Returns the Envelope<BootInfo> JSON.
  public func boot(argsJson: String) -> String {
    wire()
    let r = engineBoot(argsJson: argsJson)
    importWidgetQueue()
    return r
  }

  /// M13a: drains the old Capacitor widget queue (`frog.widget.pending` in the App Group defaults) into the engine.
  /// Rust defers until the first snapshot has landed, so this is also called after every sync run.
  public func importWidgetQueue() {
    guard let d = UserDefaults(suiteName: "group.com.olivernguyen.frog"),
          let data = d.data(forKey: "frog.widget.pending"),
          let json = String(data: data, encoding: .utf8), json != "[]" else { return }
    let out = engineImportWidgetPending(pendingJson: json)
    guard let o = try? JSONSerialization.jsonObject(with: Data(out.utf8)) as? [String: Any],
          o["ok"] as? Bool == true, let v = o["value"] as? [String: Any],
          v["deferred"] as? Bool != true, let rem = v["remainingJson"] as? String else { return }
    if rem == "[]" { d.removeObject(forKey: "frog.widget.pending") } else { d.set(Data(rem.utf8), forKey: "frog.widget.pending") }
  }
}

/// WP3's `HttpTransport` implemented with URLSession (system TLS/proxy, connection reuse).
/// Blocking by contract: Rust calls from its sync thread, never while holding the DB lock.
final class URLSessionTransport: HttpTransport {
  private let session: URLSession = {
    let c = URLSessionConfiguration.default
    c.waitsForConnectivity = false
    c.requestCachePolicy = .reloadIgnoringLocalCacheData
    c.httpAdditionalHeaders = ["Accept": "application/json"]
    return URLSession(configuration: c)
  }()

  func send(req: HttpRequest) throws -> HttpResponse {
    guard let url = URL(string: req.url) else { throw TransportError.Failed(msg: "bad url") }
    var r = URLRequest(url: url, timeoutInterval: Double(req.timeoutMs) / 1000)
    r.httpMethod = req.method
    for h in req.headers { r.setValue(h.value, forHTTPHeaderField: h.name) }
    r.httpBody = req.body?.data(using: .utf8)
    let sem = DispatchSemaphore(value: 0)
    var out: Result<HttpResponse, TransportError> = .failure(.Failed(msg: "no response"))
    // Byte transfers: upload a local file as the raw body (streamed from disk) and/or save the response to a file.
    let upload: URL? = req.bodyFile.map { URL(fileURLWithPath: $0.hasPrefix("file://") ? String($0.dropFirst(7)) : $0) }
    let saveTo: URL? = req.saveTo.map { URL(fileURLWithPath: $0) }
    let done: (Data?, URLResponse?, Error?) -> Void = { data, resp, error in
      defer { sem.signal() }
      if let e = error as? URLError {
        switch e.code {
        case .notConnectedToInternet, .networkConnectionLost, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed, .dataNotAllowed:
          out = .failure(.Offline(msg: e.localizedDescription))
        case .timedOut: out = .failure(.Timeout(msg: e.localizedDescription))
        default: out = .failure(.Failed(msg: "\(e.code.rawValue) \(e.localizedDescription)"))
        }
        return
      }
      if let error { out = .failure(.Failed(msg: error.localizedDescription)); return }
      let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
      out = .success(HttpResponse(status: UInt16(status), body: String(data: data ?? Data(), encoding: .utf8) ?? ""))
    }
    if let upload {
      guard FileManager.default.fileExists(atPath: upload.path) else { throw TransportError.Failed(msg: "upload file missing: \(upload.lastPathComponent)") }
      session.uploadTask(with: r, fromFile: upload, completionHandler: done).resume()
    } else if let saveTo {
      session.downloadTask(with: r) { tmp, resp, error in
        var status = 0
        if let tmp, let http = resp as? HTTPURLResponse {
          status = http.statusCode
          if (200..<300).contains(status) { try? FileManager.default.removeItem(at: saveTo); try? FileManager.default.moveItem(at: tmp, to: saveTo) }
        }
        done(Data(), status == 0 ? nil : resp, error)
      }.resume()
    } else {
      session.dataTask(with: r, completionHandler: done).resume()
    }
    sem.wait()
    return try out.get()
  }
}
