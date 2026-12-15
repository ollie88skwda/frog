// WP11 / C-W1: lock-screen/home widget Log with the app NOT running (killed), then C-W2 is covered by the engine test.
// Pre-req (scripted in README.md): seed-plan.json copied to <AppGroup>/widget-plan.json, app terminated.
import XCTest

final class FrogWidgetUITests: XCTestCase {
  let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  func addWidgetIfNeeded() {
    if home.otherElements["widget-weight-reps"].exists || home.staticTexts["widget-weight-reps"].exists { return }
    home.activate()
    home.otherElements["Home screen icons"].firstMatch.press(forDuration: 1.5)
    home.buttons["Edit"].firstMatch.tap(); // jiggle menu
    if home.buttons["Add Widget"].waitForExistence(timeout: 3) { home.buttons["Add Widget"].tap() }
    let search = home.searchFields.firstMatch
    XCTAssertTrue(search.waitForExistence(timeout: 5)); search.tap(); search.typeText("Frog")
    home.cells.firstMatch.tap()
    home.buttons["Add Widget"].firstMatch.tap()
    home.buttons["Done"].firstMatch.tap()
  }

  func testLogFromWidgetWithAppKilled() throws {
    XCUIApplication(bundleIdentifier: "com.olivernguyen.frog").terminate()
    addWidgetIfNeeded()
    let value = home.staticTexts["widget-weight-reps"].firstMatch
    XCTAssertTrue(value.waitForExistence(timeout: 10))
    XCTAssertTrue(value.label.contains("175"))
    add(XCTAttachment(screenshot: home.screenshot()))
    home.buttons["widget-log"].firstMatch.tap()
    sleep(3)
    add(XCTAttachment(screenshot: home.screenshot()))
  }
}
