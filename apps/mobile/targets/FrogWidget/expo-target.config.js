/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: "widget",
  name: "FrogWidget",
  displayName: "Frog",
  bundleIdentifier: ".FrogWidget",
  deploymentTarget: "17.0",
  frameworks: ["SwiftUI", "WidgetKit", "ActivityKit", "AppIntents"],
  // _shared/*.swift is linked into this target and the app (LiveActivityIntents must exist in the app process).
  entitlements: {
    "com.apple.security.application-groups": ["group.com.olivernguyen.frog"],
  },
});
