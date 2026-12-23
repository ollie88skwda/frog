// JS <-> widget bridge (registered in FrogBridgeViewController). The web app
// publishes the open session's plan, drains the queue of sets logged from
// the widget / Live Activity, and hears "changed" whenever an intent ran
// while the app was alive. See docs/ios-widget.md.
import ActivityKit
import Capacitor
import Foundation
import WidgetKit

@objc(FrogWidgetPlugin)
public class FrogWidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "FrogWidgetPlugin"
    public let jsName = "FrogWidget"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setPlan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ackPending", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise),
    ]

    private var observer: NSObjectProtocol?

    override public func load() {
        observer = NotificationCenter.default.addObserver(
            forName: .frogWidgetChanged, object: nil, queue: .main
        ) { [weak self] _ in
            self?.notifyListeners("changed", data: [:])
        }
    }

    deinit {
        if let observer { NotificationCenter.default.removeObserver(observer) }
    }

    /// `{ plan }`: replaces the plan (cursor 0 = the next unlogged set) and
    /// starts / updates the Live Activity. Sets still waiting in the queue
    /// are skipped so the widget never re-offers a set it already logged.
    @objc func setPlan(_ call: CAPPluginCall) {
        guard let raw = call.getObject("plan"),
              let data = try? JSONSerialization.data(withJSONObject: raw),
              var plan = try? JSONDecoder().decode(WorkoutPlan.self, from: data)
        else {
            call.reject("FROG_WIDGET_BAD_PLAN: setPlan needs { plan: WorkoutPlan }", "BAD_PLAN")
            return
        }
        WorkoutStore.mutate {
            let queued = Set(WorkoutStore.pending().map { "\($0.seId)#\($0.setNo)" })
            plan.slots.removeAll { queued.contains("\($0.seId)#\($0.setNo)") }
            plan.cursor = 0
            WorkoutStore.save(plan)
        }
        Task { @MainActor in
            await self.ensureActivity(for: plan)
            await frogRefreshSurfaces(plan)
            call.resolve()
        }
    }

    /// `{ plan, pending }` as stored in the App Group.
    @objc func getState(_ call: CAPPluginCall) {
        let enc = JSONEncoder()
        func json<T: Encodable>(_ v: T) -> Any {
            guard let d = try? enc.encode(v) else { return NSNull() }
            return (try? JSONSerialization.jsonObject(with: d)) ?? NSNull()
        }
        call.resolve([
            "plan": WorkoutStore.plan().map { json($0) } ?? NSNull(),
            "pending": json(WorkoutStore.pending()),
        ])
    }

    /// `{ ids }`: drops replayed rows from the queue (after Convex accepted them).
    @objc func ackPending(_ call: CAPPluginCall) {
        let ids = Set((call.getArray("ids") as? [String]) ?? [])
        WorkoutStore.mutate {
            WorkoutStore.savePending(WorkoutStore.pending().filter { !ids.contains($0.id) })
        }
        call.resolve()
    }

    /// No open session (finished / discarded / signed out): end everything.
    @objc func clear(_ call: CAPPluginCall) {
        WorkoutStore.mutate { WorkoutStore.save(nil) }
        Task { @MainActor in
            await frogRefreshSurfaces(nil)
            call.resolve()
        }
    }

    @MainActor
    private func ensureActivity(for plan: WorkoutPlan) async {
        guard #available(iOS 16.2, *) else { return }
        guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
        let running = Activity<WorkoutActivityAttributes>.activities
        if running.contains(where: { $0.attributes.sessionId == plan.sessionId }) { return }
        for a in running { await a.end(nil, dismissalPolicy: .immediate) }
        do {
            _ = try Activity.request(
                attributes: WorkoutActivityAttributes(sessionId: plan.sessionId),
                content: ActivityContent(
                    state: WorkoutActivityAttributes.ContentState(plan: plan),
                    staleDate: nil
                )
            )
        } catch {
            NSLog("FROG_LIVE_ACTIVITY_START_FAILED: %@", String(describing: error))
        }
    }
}

/// Registers the app's own plugin (Capacitor only auto-registers packages).
class FrogBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(FrogWidgetPlugin())
    }
}
