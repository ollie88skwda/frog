// Frog widget extension: home/lock-screen widget + workout Live Activity.
// Spec: design/spec.md "Widget / Live Activity": exercise, weight x reps, ONE big Log button.
// M7: the extension never links Rust or opens SQLite; it reads widget-plan.json and runs the
// shared intents (_shared/FrogWidgetShared.swift), which iOS performs in the app process.
import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

// Frog theme tokens (apps/mobile/src/theme/colors.ts), Day and Night.
private extension Color {
  init(_ hex: UInt32) { self.init(red: Double((hex >> 16) & 255) / 255, green: Double((hex >> 8) & 255) / 255, blue: Double(hex & 255) / 255) }
  static func fern(_ day: UInt32, _ night: UInt32, _ scheme: ColorScheme) -> Color { Color(scheme == .dark ? night : day) }
}
private struct Pal {
  let scheme: ColorScheme
  var bg: Color { .fern(0xfcf9f4, 0x191513, scheme) }
  var surface: Color { .fern(0xece5da, 0x292421, scheme) }
  var text: Color { .fern(0x211816, 0xece7df, scheme) }
  var text2: Color { .fern(0x5d4f4a, 0xc4bcb4, scheme) }
  var accent: Color { .fern(0x211816, 0x99c195, scheme) }       // Day: ink button; Night: Fern
  var onAccent: Color { .fern(0xfcf9f4, 0x191513, scheme) }
}

private let scheme = "com.olivernguyen.frog"
private func openURL(_ sessionId: String?) -> URL {
  URL(string: sessionId.map { "\(scheme)://widget/session/\($0)" } ?? "\(scheme)://widget/today")!
}

/// What every surface draws.
struct SetCard: Equatable {
  var exercise = "", value = "", sub = "", header = ""
  var restStart: Date?
  var finished = false, supported = true, enabled = true, idle = false
  var idleTitle = "", idleDetail = ""
  var setIndex = 0, setCount = 0, unsynced = 0
  var rir: Int?
  var hasReps = true
  /// "lb" or "kg"; empty when the set has no weight.
  var unit = ""
  init() {}

  init(state s: WorkoutActivityAttributes.ContentState) {
    exercise = s.exercise; finished = s.finished; supported = s.supported; enabled = s.enabled
    rir = s.rir; hasReps = s.hasReps
    setIndex = s.setIndex; setCount = s.setCount; unsynced = s.unsynced; restStart = s.restStartedAt
    var parts: [String] = []
    unit = s.hasWeight ? frogUnitLabel(s.unit) : ""
    if s.hasWeight { parts.append("\(frogNum(s.weight)) \(frogUnitLabel(s.unit))") }
    if s.hasReps { parts.append(s.reps.map(String.init) ?? "–") }
    value = parts.joined(separator: " × ")
    var sub: [String] = []
    if let l = s.last { sub.append("last \(l)") }
    if s.unsynced > 0 { sub.append("\(s.unsynced) to sync") }
    self.sub = sub.joined(separator: " · ")
    header = "Set \(s.setIndex) of \(s.setCount)"
  }
  init(plan: WidgetPlan?) {
    if let plan, plan.sessionId != nil { self.init(state: .init(plan: plan)); return }
    self.init()
    do {
      idle = true; idleTitle = plan?.idle?.title ?? "No workout running"; idleDetail = plan?.idle?.detail ?? "Open Frog to start"
    }
  }
  var logLabel: String { "Log set \(setIndex)" }
}

private struct StepButton: View {
  @Environment(\.colorScheme) var cs
  let field: String; let direction: Int
  var body: some View {
    let p = Pal(scheme: cs)
    Button(intent: AdjustSetIntent(field: field, direction: direction)) {
      Image(systemName: direction < 0 ? "minus" : "plus").font(.system(size: 17, weight: .bold))
        .foregroundStyle(p.text).frame(width: 44, height: 44).background(p.surface, in: Circle())
    }
    .buttonStyle(.plain)
    .accessibilityLabel("\(direction < 0 ? "Decrease" : "Increase") \(field)")
  }
}

/// The pair says which number it changes.
private struct WeightSteps: View {
  @Environment(\.colorScheme) var cs
  let unit: String
  var body: some View {
    HStack(spacing: 4) {
      StepButton(field: "weight", direction: -1)
      if !unit.isEmpty { Text(unit).font(.system(size: 13, weight: .semibold)).foregroundStyle(Pal(scheme: cs).text2).fixedSize() }
      StepButton(field: "weight", direction: 1)
    }
  }
}

/// RIR is first-class: always shown beside weight x reps, one tap -1/+1 (clamped 0...5 in the intent).
private struct RirRow: View {
  @Environment(\.colorScheme) var cs
  let rir: Int?
  var body: some View {
    let p = Pal(scheme: cs)
    HStack(spacing: 8) {
      Text(rir.map { "\($0) RIR" } ?? "RIR –").font(.system(size: 17, weight: .bold)).monospacedDigit().foregroundStyle(p.text).lineLimit(1).minimumScaleFactor(0.8)
        .accessibilityIdentifier("widget-rir")
      Spacer(minLength: 4)
      StepButton(field: "rir", direction: -1)
      StepButton(field: "rir", direction: 1)
    }
  }
}

private struct LogButton: View {
  @Environment(\.colorScheme) var cs
  let title: String; var height: CGFloat = 56; var id = "widget-log"
  var body: some View {
    let p = Pal(scheme: cs)
    Button(intent: LogCurrentSetIntent()) {
      Text(title).font(.system(size: 17, weight: .bold)).foregroundStyle(p.onAccent)
        .frame(maxWidth: .infinity, minHeight: height)
        .background(p.accent, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
    .buttonStyle(.plain)
    .accessibilityIdentifier(id)
  }
}

/// m5: system-rendered count-up, no per-second updates.
private struct RestText: View {
  let start: Date?
  var body: some View {
    if let start { Text(start, style: .timer).monospacedDigit().accessibilityIdentifier("la-rest") }
  }
}

private struct Message: View {
  @Environment(\.colorScheme) var cs
  let title: String; let detail: String
  var body: some View {
    let p = Pal(scheme: cs)
    VStack(alignment: .leading, spacing: 4) {
      Text(title).font(.system(size: 17, weight: .bold)).foregroundStyle(p.text)
      Text(detail).font(.system(size: 15)).foregroundStyle(p.text2)
    }.frame(maxWidth: .infinity, alignment: .leading)
  }
}

private struct Hero: View {
  @Environment(\.colorScheme) var cs
  let card: SetCard; var valueSize: CGFloat = 34; var idPrefix = "widget"
  var body: some View {
    let p = Pal(scheme: cs)
    VStack(alignment: .leading, spacing: 2) {
      Text(card.exercise).font(.system(size: 17, weight: .semibold)).foregroundStyle(p.text).lineLimit(1)
        .accessibilityIdentifier("widget-exercise")
      Text(card.value).font(.system(size: valueSize, weight: .bold)).monospacedDigit().foregroundStyle(p.text)
        .minimumScaleFactor(0.6).lineLimit(1).accessibilityIdentifier("widget-weight-reps")
    }
  }
}

/// Full logger: lock screen Live Activity and the medium widget.
private struct LoggerBody: View {
  @Environment(\.colorScheme) var cs
  let card: SetCard; var activity = false
  var body: some View {
    let p = Pal(scheme: cs)
    if !card.enabled {
      Message(title: "Lock-screen logging is off", detail: "Turn it on in Frog, You, Settings.")
    } else if card.finished {
      Message(title: "All planned sets logged", detail: "Open Frog to add more or finish.")
    } else if !card.supported {
      VStack(alignment: .leading, spacing: 6) {
        Text(card.exercise).font(.system(size: 17, weight: .semibold)).foregroundStyle(p.text)
        Text("\(card.header) · Log this one in Frog").font(.system(size: 15)).foregroundStyle(p.text2)
        Text("Open Frog").font(.system(size: 17, weight: .bold)).foregroundStyle(p.onAccent)
          .frame(maxWidth: .infinity, minHeight: 56).background(p.accent, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
      }
    } else {
      VStack(spacing: 8) {
        HStack {
          Text(card.header).font(.system(size: 15, weight: .semibold)).foregroundStyle(p.text2)
          Spacer(minLength: 6)
          if activity { RestText(start: card.restStart).font(.system(size: 15, weight: .semibold)).foregroundStyle(p.text2) }
        }
        HStack(alignment: .center) {
          Hero(card: card)
          Spacer(minLength: 4)
          WeightSteps(unit: card.unit)
        }
        if card.hasReps { RirRow(rir: card.rir) }
        if !card.sub.isEmpty { Text(card.sub).font(.system(size: 13)).foregroundStyle(p.text2).frame(maxWidth: .infinity, alignment: .leading) }
        LogButton(title: card.logLabel, id: activity ? "la-log" : "widget-log")
      }
    }
  }
}

// MARK: - Live Activity

struct WorkoutLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutActivityAttributes.self) { context in
      LiveBody(card: SetCard(state: context.state))
        .padding(14)
        .activityBackgroundTint(Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0x19/255, green: 0x15/255, blue: 0x13/255, alpha: 1) : UIColor(red: 0xfc/255, green: 0xf9/255, blue: 0xf4/255, alpha: 1) }))
        .widgetURL(openURL(context.attributes.sessionId))
    } dynamicIsland: { context in
      let card = SetCard(state: context.state)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.center) {
          HStack { Text(card.exercise).font(.system(size: 17, weight: .semibold)).lineLimit(1); Spacer(); Text(card.header).font(.system(size: 15)) }
        }
        DynamicIslandExpandedRegion(.bottom) {
          if card.finished || !card.supported || !card.enabled {
            Text(card.finished ? "All planned sets logged" : "Open Frog").font(.system(size: 17, weight: .bold))
          } else {
            VStack(spacing: 8) {
              HStack { Text(card.value).font(.system(size: 34, weight: .bold)).monospacedDigit().minimumScaleFactor(0.6)
                Spacer(); WeightSteps(unit: card.unit) }
              if card.hasReps { RirRow(rir: card.rir) }
              LogButton(title: card.logLabel, height: 44, id: "la-log")
            }
          }
        }
      } compactLeading: {
        Text(card.finished ? "Done" : "\(card.setIndex)/\(card.setCount)").font(.system(size: 13, weight: .bold)).monospacedDigit()
      } compactTrailing: {
        if let s = card.restStart { Text(s, style: .timer).font(.system(size: 13, weight: .semibold)).monospacedDigit().frame(width: 48) }
      } minimal: {
        Text("\(card.setIndex)").font(.system(size: 13, weight: .bold)).monospacedDigit()
      }
      .widgetURL(openURL(context.attributes.sessionId))
    }
  }
}
private struct LiveBody: View {
  let card: SetCard
  var body: some View { LoggerBody(card: card, activity: true) }
}

// MARK: - Home / lock-screen widget

struct PlanEntry: TimelineEntry { let date: Date; let plan: WidgetPlan? }

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> PlanEntry { PlanEntry(date: .now, plan: nil) }
  func getSnapshot(in context: Context, completion: @escaping (PlanEntry) -> Void) { completion(PlanEntry(date: .now, plan: WidgetStore.plan())) }
  func getTimeline(in context: Context, completion: @escaping (Timeline<PlanEntry>) -> Void) {
    // Reloaded explicitly by the app and the intents (WidgetCenter) on every change.
    completion(Timeline(entries: [PlanEntry(date: .now, plan: WidgetStore.plan())], policy: .never))
  }
}

struct WorkoutWidgetView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.colorScheme) private var cs
  let entry: PlanEntry
  var body: some View {
    let card = SetCard(plan: entry.plan)
    let p = Pal(scheme: cs)
    Group {
      if card.idle { idle(card, p) }
      else {
        switch family {
        case .accessoryRectangular: accessory(card)
        case .systemSmall: small(card, p)
        default: LoggerBody(card: card)
        }
      }
    }
    .widgetURL(openURL(entry.plan?.sessionId))
    .containerBackground(for: .widget) { if family == .accessoryRectangular { AccessoryWidgetBackground() } else { p.bg } }
  }

  private func idle(_ c: SetCard, _ p: Pal) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(c.idleTitle).font(.system(size: 17, weight: .bold)).foregroundStyle(p.text).lineLimit(2)
      Text(c.idleDetail).font(.system(size: 15)).foregroundStyle(p.text2).lineLimit(2)
    }.frame(maxWidth: .infinity, alignment: .leading)
  }

  @ViewBuilder private func small(_ c: SetCard, _ p: Pal) -> some View {
    if c.finished || !c.supported || !c.enabled {
      Message(title: c.finished ? "All sets logged" : "Open Frog", detail: c.enabled ? c.exercise : "Logging is off")
    } else {
      VStack(alignment: .leading, spacing: 4) {
        Text("\(c.exercise) · \(c.setIndex)/\(c.setCount)").font(.system(size: 13, weight: .semibold)).foregroundStyle(p.text2).lineLimit(1)
          .accessibilityIdentifier("widget-exercise")
        Text(c.value).font(.system(size: 28, weight: .bold)).monospacedDigit().foregroundStyle(p.text).minimumScaleFactor(0.6).lineLimit(1)
          .accessibilityIdentifier("widget-weight-reps")
        if let r = c.rir { Text("\(r) RIR").font(.system(size: 17, weight: .bold)).monospacedDigit().foregroundStyle(p.text2).accessibilityIdentifier("widget-rir") }
        Spacer(minLength: 0)
        LogButton(title: "Log", height: 44)
      }
    }
  }

  @ViewBuilder private func accessory(_ c: SetCard) -> some View {
    if c.finished || !c.enabled {
      VStack(alignment: .leading) { Text("Frog").font(.system(size: 13, weight: .bold)); Text(c.finished ? "All sets logged" : "Logging off").font(.system(size: 13)) }
    } else {
      HStack(spacing: 6) {
        VStack(alignment: .leading, spacing: 0) {
          Text(c.exercise).font(.system(size: 13, weight: .bold)).lineLimit(1).accessibilityIdentifier("widget-exercise")
          Text(c.rir.map { "\(c.value) · \($0) RIR" } ?? c.value).font(.system(size: 15, weight: .semibold)).monospacedDigit().accessibilityIdentifier("widget-weight-reps")
        }
        Spacer(minLength: 0)
        if c.supported {
          Button(intent: LogCurrentSetIntent()) { Image(systemName: "checkmark").font(.system(size: 17, weight: .bold)).frame(width: 44, height: 44) }
            .accessibilityLabel(c.logLabel).accessibilityIdentifier("widget-log")
        }
      }
    }
  }
}

struct WorkoutWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "FrogWorkout", provider: Provider()) { WorkoutWidgetView(entry: $0) }
      .configurationDisplayName("Log a set")
      .description("Log your next set without opening Frog.")
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
  }
}

@main
struct FrogWidgetBundle: WidgetBundle {
  var body: some Widget { WorkoutWidget(); WorkoutLiveActivity() }
}
