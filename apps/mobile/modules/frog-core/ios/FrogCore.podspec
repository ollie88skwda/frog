Pod::Spec.new do |s|
  s.name           = 'FrogCore'
  s.version        = '0.1.0'
  s.summary        = 'Frog Rust core (uniffi) exposed as an Expo module'
  s.author         = 'Frog'
  s.homepage       = 'https://frog.olivernguyen.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.vendored_frameworks = 'FrogCoreRust.xcframework'
  s.source_files = '*.swift'
  # The app target imports FrogCore's swiftmodule, which references the C FFI module.
  s.user_target_xcconfig = { 'SWIFT_INCLUDE_PATHS' => '$(PODS_ROOT)/../../modules/frog-core/ios/include' }
  s.preserve_paths = 'include/**'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_INCLUDE_PATHS' => '$(PODS_TARGET_SRCROOT)/include' }
end
