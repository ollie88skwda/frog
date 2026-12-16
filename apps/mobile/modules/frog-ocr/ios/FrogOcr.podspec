Pod::Spec.new do |s|
  s.name           = 'FrogOcr'
  s.version        = '0.1.0'
  s.summary        = 'On-device text reading (Vision + PDFKit) for workout import'
  s.author         = 'Frog'
  s.homepage       = 'https://frog.olivernguyen.com'
  s.license        = 'UNLICENSED'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
