// Frog widget extension: the home/lock-screen widget and the workout Live
// Activity (lock screen + Dynamic Island). Both render the open session's
// current set and offer the same three moves as the in-app logger's
// steppers: weight −/+ (one plate step), reps −/+ (1), and "Looks good"
// (log it and move to the next set). Widgets can't take swipes or typing,
// so the ruler drag and number pad stay in the app. See docs/ios-widget.md.
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// Frog's Night palette (apps/web/src/styles/theme.css, data-mode="night").
private enum Fern {
    static let bg = Color(red: 0x19 / 255, green: 0x15 / 255, blue: 0x13 / 255)
    static let surface = Color(red: 0x29 / 255, green: 0x24 / 255, blue: 0x21 / 255)
    static let ink = Color(red: 0xEC / 255, green: 0xE7 / 255, blue: 0xDF / 255)
    static let soft = Color(red: 0xC4 / 255, green: 0xBC / 255, blue: 0xB4 / 255)
    static let accent = Color(red: 0x99 / 255, green: 0xC1 / 255, blue: 0x95 / 255)
    static let onAccent = Color(red: 0x19 / 255, green: 0x15 / 255, blue: 0x13 / 255)
}

private let appScheme = "com.olivernguyen.frog"

private func sessionURL(_ sessionId: String?) -> URL {
    if let sessionId { return URL(string: "\(appScheme)://widget/session/\(sessionId)")! }
    return URL(string: "\(appScheme)://widget/today")!
}

// MARK: - Shared pieces

/// What every surface draws: the current set, or why there isn't one.
struct SetCard: Equatable {
    var exercise: String
    var setIndex: Int
    var setCount: Int
    var weight: Double?
    var reps: Int?
    var unit: String
    var hasWeight: Bool
    var hasReps: Bool
    var supported: Bool
    var finished: Bool
    var unsynced: Int

    init(state: WorkoutActivityAttributes.ContentState) {
        exercise = state.exercise
        setIndex = state.setIndex
        setCount = state.setCount
        weight = state.weight
        reps = state.reps
        unit = state.unit
        hasWeight = state.hasWeight
        hasReps = state.hasReps
        supported = state.supported
        finished = state.finished
        unsynced = state.unsynced
    }

    var summary: String {
        var parts: [String] = []
        if hasWeight { parts.append("\(frogNum(weight)) \(frogUnitLabel(unit))") }
        if hasReps { parts.append(reps.map(String.init) ?? "–") }
        return parts.joined(separator: " × ")
    }
}

private struct StepButton: View {
    let field: String
    let direction: Int
    var size: CGFloat = 36

    var body: some View {
        Button(intent: AdjustSetIntent(field: field, direction: direction)) {
            Image(systemName: direction < 0 ? "minus" : "plus")
                .font(.system(size: size * 0.42, weight: .bold))
                .foregroundStyle(Fern.ink)
                .frame(width: size, height: size)
                .background(Fern.surface, in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(direction < 0 ? "Decrease" : "Increase") \(field)")
    }
}

private struct Stepper: View {
    let label: String
    let value: String
    let unit: String?
    let field: String
    var size: CGFloat = 36
    var valueFont: CGFloat = 26

    var body: some View {
        VStack(alignment: .center, spacing: 2) {
            Text(label.uppercased())
                .font(.system(size: 10, weight: .bold))
                .tracking(1)
                .foregroundStyle(Fern.soft)
            HStack(spacing: 6) {
                StepButton(field: field, direction: -1, size: size)
                HStack(alignment: .firstTextBaseline, spacing: 2) {
                    Text(value)
                        .font(.system(size: valueFont, weight: .bold))
                        .monospacedDigit()
                        .foregroundStyle(Fern.ink)
                        .contentTransition(.numericText())
                    if let unit {
                        Text(unit).font(.system(size: 11, weight: .semibold)).foregroundStyle(Fern.soft)
                    }
                }
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .frame(minWidth: 36)
                StepButton(field: field, direction: 1, size: size)
            }
        }
    }
}

private struct LooksGood: View {
    var height: CGFloat = 40

    var body: some View {
        Button(intent: LogSetIntent()) {
            Label("Looks good", systemImage: "checkmark")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Fern.onAccent)
                .frame(maxWidth: .infinity, minHeight: height)
                .background(Fern.accent, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(.plain)
    }
}

private struct Header: View {
    let card: SetCard

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(card.exercise)
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Fern.ink)
                .lineLimit(1)
            Spacer(minLength: 6)
            Text(card.unsynced > 0
                 ? "Set \(card.setIndex) of \(card.setCount) · \(card.unsynced) to sync"
                 : "Set \(card.setIndex) of \(card.setCount)")
                .font(.system(size: 12, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(Fern.soft)
        }
    }
}

/// The full logger: header, both steppers, Looks good. Lock-screen Live
/// Activity and the medium widget.
private struct LoggerBody: View {
    let card: SetCard
    let sessionId: String?

    var body: some View {
        if card.finished {
            Message(title: "All planned sets logged", detail: "Open Frog to add more or finish.")
        } else if !card.supported {
            VStack(alignment: .leading, spacing: 6) {
                Header(card: card)
                Text("Log this one in Frog (per-side or timed set).")
                    .font(.system(size: 13)).foregroundStyle(Fern.soft)
            }
        } else {
            VStack(spacing: 8) {
                Header(card: card)
                HStack(spacing: 8) {
                    if card.hasWeight {
                        Stepper(label: "Weight", value: frogNum(card.weight), unit: frogUnitLabel(card.unit), field: "weight")
                            .frame(maxWidth: .infinity)
                    }
                    if card.hasReps {
                        Stepper(label: "Reps", value: card.reps.map(String.init) ?? "–", unit: nil, field: "reps")
                            .frame(maxWidth: .infinity)
                    }
                }
                LooksGood()
            }
        }
    }
}

private struct Message: View {
    let title: String
    let detail: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(title).font(.system(size: 15, weight: .bold)).foregroundStyle(Fern.ink)
            Text(detail).font(.system(size: 13)).foregroundStyle(Fern.soft)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Live Activity

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
            LoggerBody(card: SetCard(state: context.state), sessionId: context.attributes.sessionId)
                .padding(14)
                .activityBackgroundTint(Fern.bg)
                .activitySystemActionForegroundColor(Fern.ink)
                .widgetURL(sessionURL(context.attributes.sessionId))
        } dynamicIsland: { context in
            let card = SetCard(state: context.state)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.center) {
                    Header(card: card).padding(.horizontal, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if card.finished {
                        Message(title: "All planned sets logged", detail: "Open Frog to finish.")
                    } else if !card.supported {
                        Message(title: card.summary, detail: "Log this one in Frog.")
                    } else {
                        VStack(spacing: 8) {
                            HStack {
                                if card.hasWeight {
                                    Stepper(label: "Weight", value: frogNum(card.weight), unit: frogUnitLabel(card.unit), field: "weight", size: 32, valueFont: 22)
                                        .frame(maxWidth: .infinity)
                                }
                                if card.hasReps {
                                    Stepper(label: "Reps", value: card.reps.map(String.init) ?? "–", unit: nil, field: "reps", size: 32, valueFont: 22)
                                        .frame(maxWidth: .infinity)
                                }
                            }
                            LooksGood(height: 36)
                        }
                    }
                }
            } compactLeading: {
                Text(card.finished ? "Done" : "\(card.setIndex)/\(card.setCount)")
                    .font(.system(size: 13, weight: .bold)).monospacedDigit()
                    .foregroundStyle(Fern.accent)
            } compactTrailing: {
                Text(card.finished ? "✓" : card.summary)
                    .font(.system(size: 13, weight: .semibold)).monospacedDigit()
                    .foregroundStyle(Fern.ink)
            } minimal: {
                Text(card.finished ? "✓" : "\(card.setIndex)")
                    .font(.system(size: 13, weight: .bold)).monospacedDigit()
                    .foregroundStyle(Fern.accent)
            }
            .widgetURL(sessionURL(context.attributes.sessionId))
            .keylineTint(Fern.accent)
        }
    }
}

// MARK: - Home / lock-screen widget

struct WorkoutEntry: TimelineEntry {
    let date: Date
    let plan: WorkoutPlan?
}

struct WorkoutProvider: TimelineProvider {
    func placeholder(in context: Context) -> WorkoutEntry { WorkoutEntry(date: .now, plan: nil) }
    func getSnapshot(in context: Context, completion: @escaping (WorkoutEntry) -> Void) {
        completion(WorkoutEntry(date: .now, plan: WorkoutStore.plan()))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<WorkoutEntry>) -> Void) {
        // Reloaded explicitly by the app and the intents on every change.
        completion(Timeline(entries: [WorkoutEntry(date: .now, plan: WorkoutStore.plan())], policy: .never))
    }
}

struct WorkoutWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: WorkoutEntry

    private var card: SetCard? {
        entry.plan.map { SetCard(state: WorkoutActivityAttributes.ContentState(plan: $0)) }
    }

    var body: some View {
        Group {
            switch family {
            case .accessoryRectangular: accessory
            case .systemSmall: small
            default: medium
            }
        }
        .widgetURL(sessionURL(entry.plan?.sessionId))
        .containerBackground(for: .widget) {
            if family == .accessoryRectangular { AccessoryWidgetBackground() } else { Fern.bg }
        }
    }

    @ViewBuilder private var idle: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("No workout running").font(.system(size: 14, weight: .bold)).foregroundStyle(Fern.ink)
            Text("Start workout")
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(Fern.onAccent)
                .frame(maxWidth: .infinity, minHeight: 36)
                .background(Fern.accent, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }

    @ViewBuilder private var medium: some View {
        if let card { LoggerBody(card: card, sessionId: entry.plan?.sessionId) } else { idle }
    }

    @ViewBuilder private var small: some View {
        if let card, !card.finished, card.supported {
            VStack(spacing: 4) {
                Text(card.exercise).font(.system(size: 12, weight: .bold)).foregroundStyle(Fern.ink).lineLimit(1)
                if card.hasWeight {
                    HStack(spacing: 4) {
                        StepButton(field: "weight", direction: -1, size: 28)
                        Text("\(frogNum(card.weight))").font(.system(size: 18, weight: .bold)).monospacedDigit()
                            .foregroundStyle(Fern.ink).minimumScaleFactor(0.6).frame(maxWidth: .infinity)
                        StepButton(field: "weight", direction: 1, size: 28)
                    }
                }
                if card.hasReps {
                    HStack(spacing: 4) {
                        StepButton(field: "reps", direction: -1, size: 28)
                        Text("× \(card.reps.map(String.init) ?? "–")").font(.system(size: 18, weight: .bold)).monospacedDigit()
                            .foregroundStyle(Fern.ink).frame(maxWidth: .infinity)
                        StepButton(field: "reps", direction: 1, size: 28)
                    }
                }
                LooksGood(height: 30)
            }
        } else if let card {
            Message(title: card.finished ? "All sets logged" : card.exercise,
                    detail: card.finished ? "Open Frog to finish." : "Log this one in Frog.")
        } else {
            idle
        }
    }

    // Lock screen (monochrome): summary plus Looks good; −/+ live on the
    // Live Activity, which has the room for them.
    @ViewBuilder private var accessory: some View {
        if let card, !card.finished {
            HStack(spacing: 6) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(card.exercise).font(.system(size: 13, weight: .bold)).lineLimit(1)
                    Text(card.summary).font(.system(size: 13)).monospacedDigit()
                    Text("Set \(card.setIndex)/\(card.setCount)").font(.system(size: 11)).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
                if card.supported {
                    Button(intent: LogSetIntent()) {
                        Image(systemName: "checkmark").font(.system(size: 16, weight: .bold))
                            .frame(width: 36, height: 36)
                    }
                    .accessibilityLabel("Looks good")
                }
            }
        } else {
            VStack(alignment: .leading) {
                Text("Frog").font(.system(size: 13, weight: .bold))
                Text(card == nil ? "Start workout" : "All sets logged").font(.system(size: 13))
            }
        }
    }
}

struct WorkoutWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "FrogWorkout", provider: WorkoutProvider()) { entry in
            WorkoutWidgetView(entry: entry)
        }
        .configurationDisplayName("Log a set")
        .description("Log your next set without opening Frog.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

@main
struct FrogWidgetBundle: WidgetBundle {
    var body: some Widget {
        WorkoutWidget()
        WorkoutLiveActivity()
    }
}
