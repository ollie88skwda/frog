import ExpoModulesCore
import QuartzCore

// Thin JSI bridge over the uniffi-generated Swift API (frog_core.swift).
// Sync functions on purpose: the log path must not hop threads.
public class FrogCoreModule: Module {
  private var store: FrogStore?

  private func dict(_ s: SetLog) -> [String: Any?] {
    ["id": s.id, "sessionExerciseId": s.sessionExerciseId, "setNo": s.setNo, "setType": s.setType,
     "side": s.side, "weightKg": s.weightKg, "reps": s.reps, "rir": s.rir, "completed": s.completed,
     "createdAt": s.createdAt, "updatedAt": s.updatedAt]
  }

  public func definition() -> ModuleDefinition {
    Name("FrogCore")

    Function("ping") { (x: Int) -> Int in Int(frog_core_ping(x)) }
    Function("version") { coreVersion() }

    Function("e1rm") { (w: Double, reps: Double, rir: Double?) -> Double? in
      e1rmValue(weightKg: w, reps: reps, rir: rir)
    }

    Function("open") { (name: String) -> String in
      let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let path = dir.appendingPathComponent(name).path
      self.store = try FrogStore.open(path: path)
      return path
    }

    Function("logSet") { (input: [String: Any]) -> [String: Any?] in
      guard let store = self.store else { throw Exception(name: "FROG_STORE_CLOSED", description: "open() first") }
      let t0 = CACurrentMediaTime()
      let set = SetLog(
        id: input["id"] as! String,
        sessionExerciseId: input["sessionExerciseId"] as! String,
        setNo: UInt32(input["setNo"] as? Int ?? 1),
        setType: input["setType"] as? String ?? "normal",
        side: input["side"] as? String,
        weightKg: input["weightKg"] as? Double,
        reps: input["reps"] as? Double,
        rir: input["rir"] as? Double,
        completed: true, createdAt: 0, updatedAt: 0)
      let r = try store.logSet(set: set)
      return ["set": self.dict(r.set), "sets": r.sets.map { self.dict($0) }, "pending": r.pending,
              "rustUs": r.rustUs, "nativeUs": Int((CACurrentMediaTime() - t0) * 1_000_000)]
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

    Function("pendingCount") { () -> Int in
      try self.store?.pending(limit: 10000).count ?? 0
    }
  }
}

@inline(__always) func frog_core_ping(_ x: Int) -> UInt32 { ping(x: UInt32(x)) }
