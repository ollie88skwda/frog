import SwiftUI
import WidgetKit

// Spike d (M12): the extension never links Rust or opens SQLite (M7). It only reads
// widget-plan.json from the App Group, which the app process rewrites after each change.
// WP11 owns this directory from here on.
private let appGroup = "group.com.olivernguyen.frog"

struct PlanEntry: TimelineEntry {
  let date: Date
  let text: String
}

private func readPlan() -> String {
  guard let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup) else {
    return "no app group"
  }
  guard let data = try? Data(contentsOf: dir.appendingPathComponent("widget-plan.json")),
        let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
  else { return "no plan" }
  return (obj["next"] as? String) ?? "plan unreadable"
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> PlanEntry { PlanEntry(date: Date(), text: "Next set") }
  func getSnapshot(in context: Context, completion: @escaping (PlanEntry) -> Void) {
    completion(PlanEntry(date: Date(), text: readPlan()))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<PlanEntry>) -> Void) {
    completion(Timeline(entries: [PlanEntry(date: Date(), text: readPlan())], policy: .never))
  }
}

struct FrogWidgetView: View {
  let entry: PlanEntry
  var body: some View {
    Text(entry.text).font(.headline).containerBackground(.background, for: .widget)
  }
}

@main
struct FrogWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "FrogWidget", provider: Provider()) { FrogWidgetView(entry: $0) }
      .configurationDisplayName("Frog")
      .description("Your next set.")
      .supportedFamilies([.systemSmall])
  }
}
