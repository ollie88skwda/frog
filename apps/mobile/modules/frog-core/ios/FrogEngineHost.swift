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
    return engineBoot(argsJson: argsJson)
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
    session.dataTask(with: r) { data, resp, error in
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
    }.resume()
    sem.wait()
    return try out.get()
  }
}
