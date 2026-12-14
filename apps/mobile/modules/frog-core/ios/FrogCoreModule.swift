import ExpoModulesCore

// Frozen wire shape (crates/frog-core/API.md §1): boot / call / callAsync / syncRun + events.
// All payloads are JSON strings so a new engine method never touches this file.
public class FrogCoreModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FrogCore")
    Events("onChange", "onSyncStatus")

    OnCreate {
      FrogEngineHost.shared.wire()
      FrogEngineHost.shared.onEvent = { [weak self] ev, json in
        self?.sendEvent(ev, ["json": json])
      }
    }
    OnDestroy { FrogEngineHost.shared.onEvent = nil }

    // Perf checks (C-P1/C-P2): wall-clock ms when this process started.
    Function("processStartMs") { () -> Double in
      var info = kinfo_proc(); var size = MemoryLayout<kinfo_proc>.stride
      var mib: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_PID, getpid()]
      sysctl(&mib, 4, &info, &size, nil, 0)
      let t = info.kp_proc.p_un.__p_starttime
      return Double(t.tv_sec) * 1000 + Double(t.tv_usec) / 1000
    }
    // Diagnostics sink for perf checks (Release builds drop console.log): appends a line to Documents/frog-perf.log.
    Function("perfLog") { (line: String) in
      let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("frog-perf.log")
      let data = (line + "\n").data(using: .utf8)!
      if let h = try? FileHandle(forWritingTo: url) { h.seekToEndOfFile(); h.write(data); try? h.close() } else { try? data.write(to: url) }
    }
    Function("dbDir") { FrogEngineHost.dbDir }
    Function("boot") { (argsJson: String) -> String in FrogEngineHost.shared.boot(argsJson: argsJson) }
    Function("call") { (method: String, argsJson: String) -> String in engineCall(method: method, argsJson: argsJson) }
    AsyncFunction("callAsync") { (method: String, argsJson: String) -> String in
      engineCallAsync(method: method, argsJson: argsJson)
    }
    AsyncFunction("syncRun") { (jwt: String) -> String in
      let r = engineSyncRun(jwt: jwt)
      FrogEngineHost.shared.importWidgetQueue()
      return r
    }

    // M7: the app process writes the widget plan; the extension only reads this JSON.
    Function("writeWidgetPlan") { (json: String) -> String in
      guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.olivernguyen.frog") else {
        throw Exception(name: "FROG_APP_GROUP_MISSING", description: "App Group container unavailable (check signing entitlements)")
      }
      let url = dir.appendingPathComponent("widget-plan.json")
      try json.write(to: url, atomically: true, encoding: .utf8)
      return url.path
    }
  }
}
