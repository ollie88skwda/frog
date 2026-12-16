// WP11. Compiled into BOTH the app target and the FrogWidget extension (linked via
// (this directory, `_shared`: @bacons/apple-targets links it into both targets)).
//
// M7: only the app process opens SQLite. The extension reads `widget-plan.json` (App Group file,
// written by the app via FrogCore.writeWidgetPlan, shape = WidgetPlan below) and never links Rust.
// Buttons run LiveActivityIntents, which iOS performs in the APP process (launching it in the
// background when it is not running). There the intent calls the process Rust singleton
// (FrogEngineHost.shared) so JS and the intent share one connection and mutex. If the engine
// can't take the write, the set is appended to the App Group queue `frog.widget.pending`
// (shape = crates/frog-core/src/sync/widget.rs `Pending`), which the sync engine imports on boot.
import Foundation
import AppIntents
import WidgetKit
#if canImport(ActivityKit)
import ActivityKit
#endif
#if canImport(FrogCore)
internal import FrogCore
#endif

let frogAppGroup = "group.com.olivernguyen.frog"
let frogKgPerLb = 0.45359237

// MARK: - Plan (JSON in the App Group)

/// One set the widget can log. Weight is in the DISPLAY unit (`WidgetPlan.unit`), like the entry fields.
struct WidgetSlot: Codable, Hashable {
  var seId: String
  var exercise: String
  /// Engine set number (`set.log.setNo`).
  var setNo: Int
  /// 1-based position, "Set 3 of 4".
  var setIndex: Int
  var setCount: Int
  var weight: Double?
  var reps: Int?
  var rir: Int?
  var hasWeight: Bool
  var hasReps: Bool
  /// False for unilateral / timed / distance sets: the widget only offers "Open Frog".
  var supported: Bool
  /// "normal" | "warmup"
  var setType: String
  /// "175 × 8" from last time, shown small.
  var last: String?
}

struct WidgetIdle: Codable, Hashable {
  var title: String
  var detail: String?
}

struct WidgetPlan: Codable {
  var v: Int = 1
  /// nil = no workout running (idle card).
  var sessionId: String?
  var unit: String = "kg"
  /// Settings toggle "Log from lock screen".
  var enabled: Bool = true
  var slots: [WidgetSlot] = []
  var cursor: Int = 0
  var loggedCount: Int = 0
  /// ms epoch of the last logged set; drives the count-up rest timer.
  var restStartedAt: Double?
  var updatedAt: Double = 0
  var startedAt: Double?
  var idle: WidgetIdle?
  /// Free text for the first spike plan format; unused by the UI.
  var next: String?

  var current: WidgetSlot? { cursor >= 0 && cursor < slots.count ? slots[cursor] : nil }
  var weightStep: Double { unit == "lb" ? 5 : 2.5 }
}

/// A set logged while the engine could not take the write. Matches `Pending` in sync/widget.rs exactly:
/// camelCase, `weight` in the display `unit`, optional `rir` (omitted when nil), `loggedAt` ms.
struct PendingLog: Codable {
  var id: String
  var sessionId: String
  var seId: String
  var setNo: Int
  var weight: Double?
  var reps: Double?
  var rir: Int?
  var unit: String
  var setType: String
  var loggedAt: Double
}

enum WidgetStore {
  static let pendingKey = "frog.widget.pending"
  private static let lock = NSLock()
  static var defaults: UserDefaults? { UserDefaults(suiteName: frogAppGroup) }
  static var planURL: URL? {
    FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: frogAppGroup)?.appendingPathComponent("widget-plan.json")
  }

  static func plan() -> WidgetPlan? {
    guard let url = planURL, let data = try? Data(contentsOf: url) else { return nil }
    return try? JSONDecoder().decode(WidgetPlan.self, from: data)
  }

  /// Atomic: the extension never sees a half-written file.
  static func save(_ plan: WidgetPlan) {
    guard let url = planURL, let data = try? JSONEncoder().encode(plan) else { return }
    try? data.write(to: url, options: .atomic)
  }

  static func pending() -> [PendingLog] {
    guard let data = defaults?.data(forKey: pendingKey) else { return [] }
    return (try? JSONDecoder().decode([PendingLog].self, from: data)) ?? []
  }

  /// Read-modify-write under a lock; intents can fire back to back.
  static func appendPending(_ p: PendingLog) {
    lock.lock(); defer { lock.unlock() }
    var all = pending()
    if all.contains(where: { $0.id == p.id }) { return }
    all.append(p)
    if let data = try? JSONEncoder().encode(all) { defaults?.set(data, forKey: pendingKey) }
  }

  /// For the sync engine import on boot: the JSON string `import_pending` takes (nil when empty).
  static func pendingJSON() -> String? {
    guard let data = defaults?.data(forKey: pendingKey), !pending().isEmpty else { return nil }
    return String(data: data, encoding: .utf8)
  }

  /// Write back `ImportReport.remaining_json` (`[]` removes the key).
  static func setPendingJSON(_ json: String) {
    lock.lock(); defer { lock.unlock() }
    if json == "[]" || json.isEmpty { defaults?.removeObject(forKey: pendingKey) }
    else { defaults?.set(Data(json.utf8), forKey: pendingKey) }
  }
}

// MARK: - Display helpers

func frogNum(_ v: Double?) -> String {
  guard let v else { return "–" }
  let r = (v * 100).rounded() / 100
  return r == r.rounded() ? String(Int(r)) : String(r)
}
func frogUnitLabel(_ unit: String) -> String { unit == "lb" ? "lb" : "kg" }

extension WidgetSlot {
  /// "175 lb × 8" / "80 kg × 5" / "12" (reps only) / "60 kg" (weight only).
  func summary(unit: String) -> String {
    var parts: [String] = []
    if hasWeight { parts.append("\(frogNum(weight)) \(frogUnitLabel(unit))") }
    if hasReps { parts.append(reps.map(String.init) ?? "–") }
    return parts.joined(separator: " × ")
  }
}

// MARK: - Live Activity attributes (shared by app and extension)

#if canImport(ActivityKit)
struct WorkoutActivityAttributes: ActivityAttributes {
  /// m5: well under 4 KB; the rest timer is a start date rendered by `Text(.., style: .timer)`.
  struct ContentState: Codable, Hashable {
    var exercise: String
    var setIndex: Int
    var setCount: Int
    var weight: Double?
    var reps: Int?
    var rir: Int?
    var unit: String
    var hasWeight: Bool
    var hasReps: Bool
    var supported: Bool
    var finished: Bool
    var enabled: Bool
    var last: String?
    var restStartedAt: Date?
    /// Sets logged from here that the engine has not taken yet.
    var unsynced: Int
  }
  var sessionId: String
}

extension WorkoutActivityAttributes.ContentState {
  init(plan: WidgetPlan) {
    let s = plan.current
    self.init(
      exercise: s?.exercise ?? "", setIndex: s?.setIndex ?? 0, setCount: s?.setCount ?? 0,
      weight: s?.weight, reps: s?.reps, rir: s?.rir, unit: plan.unit,
      hasWeight: s?.hasWeight ?? false, hasReps: s?.hasReps ?? false, supported: s?.supported ?? false,
      finished: s == nil, enabled: plan.enabled, last: s?.last,
      restStartedAt: plan.restStartedAt.map { Date(timeIntervalSince1970: $0 / 1000) },
      unsynced: WidgetStore.pending().count)
  }
}
#endif

// MARK: - Surfaces (app process)

enum WidgetSurfaces {
  /// Pushes the plan to the widget timelines and the Live Activity. Call from the app process only.
  static func refresh(_ plan: WidgetPlan?) async {
    WidgetCenter.shared.reloadAllTimelines()
    #if canImport(ActivityKit)
    let eight_h: Double = 8 * 3600 * 1000
    let live = plan.flatMap { p -> WidgetPlan? in
      guard p.sessionId != nil, p.enabled else { return nil }
      if let s = p.startedAt, Date().timeIntervalSince1970 * 1000 - s > eight_h { return nil }
      return p
    }
    for a in Activity<WorkoutActivityAttributes>.activities {
      if let live, a.attributes.sessionId == live.sessionId {
        await a.update(ActivityContent(state: .init(plan: live), staleDate: nil))
      } else {
        await a.end(nil, dismissalPolicy: .immediate)
      }
    }
    if let live, let sid = live.sessionId,
       !Activity<WorkoutActivityAttributes>.activities.contains(where: { $0.attributes.sessionId == sid }),
       ActivityAuthorizationInfo().areActivitiesEnabled {
      // Only succeeds while the app is foreground; a background refresh just skips it.
      _ = try? Activity<WorkoutActivityAttributes>.request(
        attributes: WorkoutActivityAttributes(sessionId: sid),
        content: ActivityContent(state: WorkoutActivityAttributes.ContentState(plan: live), staleDate: nil), pushType: nil)
    }
    #endif
  }
}

// MARK: - App-process entry point (called from FrogCore.writeWidgetPlan via the Objective-C runtime)

@objc(FrogWidgetSync)
final class FrogWidgetSync: NSObject {
  /// The module has just written widget-plan.json; mirror it to the widget and Live Activity.
  @objc(applyWithJson:) static func apply(json: String) {
    let plan = WidgetStore.plan()
    Task { await WidgetSurfaces.refresh(plan) }
  }
}

// MARK: - Intents

/// Serialises intent work in this process (C-W2: no overlapping read-modify-write of the plan).
actor WidgetGate {
  static let shared = WidgetGate()

  func log() async {
    guard var plan = WidgetStore.plan(), plan.enabled, plan.sessionId != nil,
          let s = plan.current, s.supported else { return }
    let id = UUID().uuidString.lowercased()
    let now = Date().timeIntervalSince1970 * 1000
    let kg = s.hasWeight ? s.weight.map { plan.unit == "lb" ? $0 * frogKgPerLb : $0 } : nil
    var setNo = s.setNo
    var taken = false
    #if canImport(FrogCore)
    // Engine write (one txn: row + outbox + onChange{source:widget}), idempotent on `id`.
    (taken, setNo) = await Self.engineLog(slot: s, id: id, kg: kg, sessionId: plan.sessionId!)
    #endif
    if !taken {
      WidgetStore.appendPending(PendingLog(
        id: id, sessionId: plan.sessionId!, seId: s.seId, setNo: setNo,
        weight: s.hasWeight ? s.weight : nil, reps: s.hasReps ? s.reps.map(Double.init) : nil, rir: s.rir,
        unit: plan.unit, setType: s.setType, loggedAt: now))
    }
    plan.cursor += 1
    plan.loggedCount += 1
    plan.restStartedAt = now
    plan.updatedAt = now
    WidgetStore.save(plan)
    await WidgetSurfaces.refresh(plan)
  }

  func adjust(field: String, direction: Int) async {
    guard var plan = WidgetStore.plan(), plan.enabled, plan.cursor < plan.slots.count else { return }
    var s = plan.slots[plan.cursor]
    if field == "weight", s.hasWeight {
      let max: Double = plan.unit == "lb" ? 1000 : 500
      let grid: Double = plan.unit == "lb" ? 1 : 0.5
      let next = ((s.weight ?? 0) + Double(direction) * plan.weightStep) / grid
      s.weight = (min(max, Swift.max(0, next.rounded() * grid)) * 100).rounded() / 100
    } else if field == "reps", s.hasReps {
      s.reps = min(100, Swift.max(0, (s.reps ?? 0) + direction))
    } else if field == "rir" {
      // Same range as the app's RIR control; blank starts from 2 (the usual working RIR).
      s.rir = min(5, Swift.max(0, (s.rir ?? 2) + direction))
    } else { return }
    plan.slots[plan.cursor] = s
    plan.updatedAt = Date().timeIntervalSince1970 * 1000
    WidgetStore.save(plan)
    await WidgetSurfaces.refresh(plan)
  }

  #if canImport(FrogCore)
  /// (accepted by the engine, set number used). Never throws; any failure falls back to the queue.
  private static func engineLog(slot s: WidgetSlot, id: String, kg: Double?, sessionId: String) async -> (Bool, Int) {
    let tz = TimeZone.current.identifier
    let boot: [String: Any] = ["dbDir": FrogEngineHost.dbDir, "timeZone": tz, "firstWeekday": Calendar.current.firstWeekday - 1]
    guard let bj = String(data: (try? JSONSerialization.data(withJSONObject: boot)) ?? Data(), encoding: .utf8) else { return (false, s.setNo) }
    _ = FrogEngineHost.shared.boot(argsJson: bj) // idempotent; no-op when the app already booted it
    // Re-read the block's next set number: the JS screen may have logged since the plan was written.
    var setNo = s.setNo
    if let v = call("session.get", ["sessionId": sessionId]), v["ok"] as? Bool == true,
       let val = v["value"] as? [String: Any], let blocks = val["blocks"] as? [[String: Any]],
       let b = blocks.first(where: { $0["id"] as? String == s.seId }),
       let pf = b["prefill"] as? [String: Any], let n = pf["setNo"] as? Int { setNo = n }
    var set: [String: Any] = ["weightKg": kg.map { $0 as Any } ?? NSNull(),
                              "reps": (s.hasReps ? s.reps.map { $0 as Any } : nil) ?? NSNull(), "setType": s.setType]
    if let r = s.rir { set["rir"] = r; set["rirMin"] = r; set["rirMax"] = r }
    guard let r = call("set.log", ["sessionExerciseId": s.seId, "set": set, "id": id, "setNo": setNo]),
          r["ok"] as? Bool == true else { return (false, setNo) }
    return (true, setNo)
  }

  private static func call(_ method: String, _ args: [String: Any]) -> [String: Any]? {
    guard let d = try? JSONSerialization.data(withJSONObject: args), let a = String(data: d, encoding: .utf8) else { return nil }
    let out = engineCall(method: method, argsJson: a)
    return (try? JSONSerialization.jsonObject(with: Data(out.utf8))) as? [String: Any]
  }
  #endif
}

struct LogCurrentSetIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Log set"
  static var description = IntentDescription("Logs the shown weight and reps and moves to the next set.")
  static var isDiscoverable: Bool = false
  static var openAppWhenRun: Bool = false
  init() {}
  func perform() async throws -> some IntentResult {
    await WidgetGate.shared.log()
    return .result()
  }
}

struct AdjustSetIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Adjust set"
  static var isDiscoverable: Bool = false
  @Parameter(title: "Field") var field: String
  @Parameter(title: "Direction") var direction: Int
  init() {}
  init(field: String, direction: Int) { self.field = field; self.direction = direction }
  func perform() async throws -> some IntentResult {
    await WidgetGate.shared.adjust(field: field, direction: direction)
    return .result()
  }
}
