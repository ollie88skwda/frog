#!/bin/bash
# Generates a throwaway UI-test project in /tmp (nothing is added to the app project).
set -e
D=/tmp/FrogWidgetUITests; rm -rf $D; mkdir -p $D; cp "$(dirname "$0")/FrogWidgetUITests.swift" $D/
cd $D
ruby -e '
require "xcodeproj"
p = Xcodeproj::Project.new("UITests.xcodeproj")
t = p.new_target(:ui_test_bundle, "FrogWidgetUITests", :ios, "17.0")
t.add_file_references([p.main_group.new_file("FrogWidgetUITests.swift")])
t.build_configurations.each { |c| c.build_settings["PRODUCT_BUNDLE_IDENTIFIER"]="com.olivernguyen.frog.uitests"; c.build_settings["GENERATE_INFOPLIST_FILE"]="YES"; c.build_settings["SWIFT_VERSION"]="5.0"; c.build_settings["DEVELOPMENT_TEAM"]="NJWLCA252M"; c.build_settings["TEST_TARGET_NAME"]="" }
p.save
Xcodeproj::XCScheme.new.tap { |s| s.add_test_target(t); s.save_as("UITests.xcodeproj","FrogWidgetUITests",true) }
'
