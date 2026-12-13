// Shared by the app target and the FrogWidget extension (compiled into both).
//
// The app (JS, through FrogWidgetPlugin) publishes a WorkoutPlan: the open
// session's upcoming sets, each prefilled like the in-app logger. The widget
// and the Live Activity render the plan's current slot; their buttons run the
// App Intents below. Every intent is a LiveActivityIntent, so iOS performs it
// in the APP's process (launching it in the background if needed): one code
// path edits the App Group store, updates the Live Activity, reloads widget
// timelines and pokes the web view. A logged set is queued in the App Group
// (`pending`); the app replays the queue to Convex with its own Clerk session
// (see docs/ios-widget.md). No token is ever stored for the extension.
import Foundation
#if canImport(ActivityKit)
import ActivityKit
#endif
import AppIntents
import WidgetKit

let frogAppGroup = "group.com.olivernguyen.frog"

/// One set the widget can log. Weight is in the DISPLAY unit (kg or lb, same
/// as the app's entry fields); the app converts to kg when it replays.
struct WorkoutSlot: Codable, Hashable {
    var seId: String
    var exercise: String
    /// Stored set_no (0-based, the app's own numbering).
    var setNo: Int
    /// 1-based position shown as "Set 2 of 4".
    var setIndex: Int
    var setCount: Int
    var weight: Double?
    var reps: Int?
    var hasWeight: Bool
    var hasReps: Bool
    /// Plate step in the display unit (the app's fieldStep: 2.5 kg / 5 lb).
    var weightStep: Double
    /// False for set shapes the widget can't log (unilateral pairs, timed or
    /// distance sets): the widget then only offers "Open Frog".
    var supported: Bool
    /// "last" | "plan" | "carry": where the prefill came from. "carry" slots
    /// take the values the user just logged for the same exercise.
    var source: String
    /// "normal" | "warmup" — logged as the set's set_type.
    var setType: String
}

struct WorkoutPlan: Codable {
    var sessionId: String
    var unit: String
    var slots: [WorkoutSlot]
    var cursor: Int
    var loggedCount: Int
    var updatedAt: Double

    var current: WorkoutSlot? { cursor < slots.count ? slots[cursor] : nil }
}

/// A set logged from the widget, waiting for the app to write it to Convex.
/// `id` is the row id (uuid v4) so the replay is idempotent (Repo.logSet).
struct PendingLog: Codable {
    var id: String
    var sessionId: String
    var seId: String
    var setNo: Int
    var weight: Double?
    var reps: Int?
    var unit: String
    var setType: String
    var loggedAt: Double
}

enum WorkoutStore {
    private static let planKey = "frog.widget.plan"
    private static let pendingKey = "frog.widget.pending"
    private static let lock = NSLock()

    static var defaults: UserDefaults? { UserDefaults(suiteName: frogAppGroup) }

    static func plan() -> WorkoutPlan? {
        guard let data = defaults?.data(forKey: planKey) else { return nil }
        return try? JSONDecoder().decode(WorkoutPlan.self, from: data)
    }

    static func save(_ plan: WorkoutPlan?) {
        if let plan, let data = try? JSONEncoder().encode(plan) {
            defaults?.set(data, forKey: planKey)
        } else {
            defaults?.removeObject(forKey: planKey)
        }
    }

    static func pending() -> [PendingLog] {
        guard let data = defaults?.data(forKey: pendingKey) else { return [] }
        return (try? JSONDecoder().decode([PendingLog].self, from: data)) ?? []
    }

    static func savePending(_ logs: [PendingLog]) {
        if logs.isEmpty {
            defaults?.removeObject(forKey: pendingKey)
        } else if let data = try? JSONEncoder().encode(logs) {
            defaults?.set(data, forKey: pendingKey)
        }
    }

    /// Serialises every read-modify-write (intents can fire back to back).
    static func mutate<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    /// Weight/reps nudge on the current slot, clamped like the app (0...max).
    static func adjust(field: String, direction: Int) -> WorkoutPlan? {
        mutate {
            guard var plan = plan(), plan.cursor < plan.slots.count else { return nil }
            var s = plan.slots[plan.cursor]
            if field == "weight", s.hasWeight {
                let maxW: Double = plan.unit == "lb" ? 1000 : 500
                // Exactly the logger's −/+ jump (Ruler.jumpBy): value ± one
                // plate step, snapped to the ruler grid (1 lb / 0.5 kg).
                let grid: Double = plan.unit == "lb" ? 1 : 0.5
                let next = (s.weight ?? 0) + Double(direction) * s.weightStep
                let snapped = (next / grid).rounded() * grid
                s.weight = (min(maxW, max(0, snapped)) * 100).rounded() / 100
            } else if field == "reps", s.hasReps {
                s.reps = min(100, max(0, (s.reps ?? 0) + direction))
            }
            s.source = "user"
            plan.slots[plan.cursor] = s
            plan.updatedAt = Date().timeIntervalSince1970 * 1000
            save(plan)
            return plan
        }
    }

    /// "Looks good": queue the current slot as a logged set and advance.
    static func logCurrent() -> WorkoutPlan? {
        mutate {
            guard var plan = plan(), let s = plan.current, s.supported else { return nil }
            // Same rule as the app's Log button: reps are required when the
            // exercise counts reps; a weight-only shape needs its weight.
            if s.hasReps && s.reps == nil { return plan }
            if !s.hasReps && s.hasWeight && s.weight == nil { return plan }
            var logs = pending()
            logs.append(PendingLog(
                id: UUID().uuidString.lowercased(),
                sessionId: plan.sessionId,
                seId: s.seId,
                setNo: s.setNo,
                weight: s.hasWeight ? s.weight : nil,
                reps: s.hasReps ? s.reps : nil,
                unit: plan.unit,
                setType: s.setType,
                loggedAt: Date().timeIntervalSince1970 * 1000
            ))
            savePending(logs)
            // The next sets of the same exercise with no last-time/plan value
            // of their own start from what was just logged (the app's
            // "previous set" placeholder).
            for i in (plan.cursor + 1)..<plan.slots.count where plan.slots[i].seId == s.seId {
                if plan.slots[i].source == "carry" {
                    plan.slots[i].weight = s.weight
                    plan.slots[i].reps = s.reps
                }
            }
            plan.cursor += 1
            plan.loggedCount += 1
            plan.updatedAt = Date().timeIntervalSince1970 * 1000
            save(plan)
            return plan
        }
    }
}

// MARK: - Live Activity

#if canImport(ActivityKit)
@available(iOS 16.1, *)
struct WorkoutActivityAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var exercise: String
        var setIndex: Int
        var setCount: Int
        var weight: Double?
        var reps: Int?
        var unit: String
        var hasWeight: Bool
        var hasReps: Bool
        var supported: Bool
        /// True once every planned set is logged (nothing left to offer).
        var finished: Bool
        var loggedCount: Int
        /// Sets logged here that the app hasn't written to Convex yet.
        var unsynced: Int
    }

    var sessionId: String
}

@available(iOS 16.1, *)
extension WorkoutActivityAttributes.ContentState {
    init(plan: WorkoutPlan) {
        let s = plan.current
        self.init(
            exercise: s?.exercise ?? "",
            setIndex: s?.setIndex ?? 0,
            setCount: s?.setCount ?? 0,
            weight: s?.weight,
            reps: s?.reps,
            unit: plan.unit,
            hasWeight: s?.hasWeight ?? false,
            hasReps: s?.hasReps ?? false,
            supported: s?.supported ?? false,
            finished: s == nil,
            loggedCount: plan.loggedCount,
            unsynced: WorkoutStore.pending().count
        )
    }
}
#endif

/// Number formatting shared by every surface: "82.5", "80", "–".
func frogNum(_ v: Double?) -> String {
    guard let v else { return "–" }
    let r = (v * 100).rounded() / 100
    return r == r.rounded() ? String(Int(r)) : String(r)
}

func frogUnitLabel(_ unit: String) -> String { unit == "lb" ? "lbs" : "kg" }

/// Pushes a plan change to every surface. Runs in the app process.
@MainActor
func frogRefreshSurfaces(_ plan: WorkoutPlan?) async {
    WidgetCenter.shared.reloadAllTimelines()
    #if canImport(ActivityKit)
    if #available(iOS 16.2, *) {
        for activity in Activity<WorkoutActivityAttributes>.activities {
            if let plan, activity.attributes.sessionId == plan.sessionId {
                await activity.update(ActivityContent(
                    state: WorkoutActivityAttributes.ContentState(plan: plan),
                    staleDate: nil
                ))
            } else {
                await activity.end(nil, dismissalPolicy: .immediate)
            }
        }
    }
    #endif
    NotificationCenter.default.post(name: .frogWidgetChanged, object: nil)
}

extension Notification.Name {
    static let frogWidgetChanged = Notification.Name("FrogWidgetChanged")
}

// MARK: - App Intents (buttons on the widget and the Live Activity)

@available(iOS 17.0, *)
struct AdjustSetIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Adjust set"
    static var isDiscoverable: Bool = false

    @Parameter(title: "Field") var field: String
    @Parameter(title: "Direction") var direction: Int

    init() {}
    init(field: String, direction: Int) {
        self.field = field
        self.direction = direction
    }

    func perform() async throws -> some IntentResult {
        let plan = WorkoutStore.adjust(field: field, direction: direction)
        await frogRefreshSurfaces(plan ?? WorkoutStore.plan())
        return .result()
    }
}

@available(iOS 17.0, *)
struct LogSetIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Log set"
    static var isDiscoverable: Bool = false

    init() {}

    func perform() async throws -> some IntentResult {
        let plan = WorkoutStore.logCurrent()
        await frogRefreshSurfaces(plan ?? WorkoutStore.plan())
        return .result()
    }
}
