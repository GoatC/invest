#!/usr/bin/env ruby
# Writes ios/LongView.xcodeproj from the files in ios/Shell, ios/Widget and ios/Native, with the xcodeproj gem (the library
# CocoaPods uses), so the project file is never typed by hand. Run it again after adding or
# removing a Swift file: `gem install xcodeproj && ruby ios/project.rb`. Hugo does not need to run
# it: the project it writes is in git.
require 'fileutils'
require 'xcodeproj'

here = __dir__
path = File.join(here, 'LongView.xcodeproj')
FileUtils.rm_rf(path)
# The project format of Xcode 14 and later; marked as checked by a current Xcode, so opening it
# offers no "update to recommended settings" (which would rewrite a file git tracks).
project = Xcodeproj::Project.new(path, false, 56)
project.root_object.attributes['LastUpgradeCheck'] = '2700'
project.root_object.attributes['LastSwiftUpdateCheck'] = '2700'
project.root_object.development_region = 'zh-Hant'
project.root_object.known_regions = ['zh-Hant', 'Base']

config = project.new_file('Config.xcconfig')
project.new_file('Local.example.xcconfig')
group = project.new_group('Shell', 'Shell')
target = project.new_target(:application, 'LongView', :ios, '26.0')

sources = Dir[File.join(here, 'Shell', '*.swift')].sort.map { |file| group.new_file(File.basename(file)) }
target.add_file_references(sources)
target.add_resources([group.new_file('Assets.xcassets')])
group.new_file('Info.plist')

project.build_configurations.each do |configuration|
  configuration.base_configuration_reference = config
  configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '26.0'
end

target.build_configurations.each do |configuration|
  settings = configuration.build_settings
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '26.0'
  settings['INFOPLIST_FILE'] = 'Shell/Info.plist'
  settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = '$(BUNDLE_ID)'
  settings['PRODUCT_NAME'] = 'LongView'
  settings['SWIFT_VERSION'] = '5.0'
  # iPhone only, upright only.
  settings['TARGETED_DEVICE_FAMILY'] = '1'
  settings['ASSETCATALOG_COMPILER_APPICON_NAME'] = 'AppIcon'
  settings['ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME'] = 'AccentColor'
  # Signed by Xcode itself with the team named in Local.xcconfig; no capability is asked for, so
  # a free Apple ID is enough.
  settings['CODE_SIGN_STYLE'] = 'Automatic'
  settings.delete('DEVELOPMENT_TEAM')
  settings.delete('MARKETING_VERSION')
  settings.delete('CURRENT_PROJECT_VERSION')
end

# The home-screen widget (docs/ios-app.md, "主畫面小工具"): an app extension inside the app, signed
# with it by the same free Apple ID; its identifier is the app's plus ".widget". It asks for no
# capability (no App Group): it fetches its figures from the site with a key of its own.
widget_group = project.new_group('Widget', 'Widget')
widget = project.new_target(:app_extension, 'LongViewWidget', :ios, '26.0')
widget_sources = Dir[File.join(here, 'Widget', '*.swift')].sort.map { |file| widget_group.new_file(File.basename(file)) }
widget.add_file_references(widget_sources)
widget_group.new_file('Info.plist')
# The widget's view and its figures are built into the app too, so ios/tests/look.sh can show them.
target.add_file_references(widget_sources.select { |ref| %w[FiguresView.swift WidgetFigures.swift].include?(ref.path) })

widget.build_configurations.each do |configuration|
  settings = configuration.build_settings
  settings['IPHONEOS_DEPLOYMENT_TARGET'] = '26.0'
  settings['INFOPLIST_FILE'] = 'Widget/Info.plist'
  settings['GENERATE_INFOPLIST_FILE'] = 'NO'
  settings['PRODUCT_BUNDLE_IDENTIFIER'] = '$(BUNDLE_ID).widget'
  settings['PRODUCT_NAME'] = 'LongViewWidget'
  settings['SWIFT_VERSION'] = '5.0'
  settings['TARGETED_DEVICE_FAMILY'] = '1'
  settings['SKIP_INSTALL'] = 'YES'
  settings['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  settings['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  settings['CODE_SIGN_STYLE'] = 'Automatic'
  settings.delete('DEVELOPMENT_TEAM')
  settings.delete('MARKETING_VERSION')
  settings.delete('CURRENT_PROJECT_VERSION')
end

# The native screens (docs/prd/12-native-app.md): ios/Native folder by folder, and the Swift package
# ios/LongViewKit, whose LongViewCore (the contract, router, client and cache, tested by `swift test`)
# the app links.
native_groups = { '.' => project.new_group('Native', 'Native') }
native_group = lambda do |folder|
  native_groups[folder] ||= native_group.(File.dirname(folder)).new_group(File.basename(folder), File.basename(folder))
end
native_sources = Dir.chdir(File.join(here, 'Native')) { Dir['**/*.swift'].sort }.map do |file|
  native_group.(File.dirname(file)).new_file(File.basename(file))
end
target.add_file_references(native_sources)

kit = project.new(Xcodeproj::Project::Object::XCLocalSwiftPackageReference)
kit.relative_path = 'LongViewKit'
project.root_object.package_references << kit
core = project.new(Xcodeproj::Project::Object::XCSwiftPackageProductDependency)
core.package = kit
core.product_name = 'LongViewCore'
target.package_product_dependencies << core
link = project.new(Xcodeproj::Project::Object::PBXBuildFile)
link.product_ref = core
target.frameworks_build_phase.files << link

target.add_dependency(widget)
embed = target.new_copy_files_build_phase('Embed Foundation Extensions')
embed.symbol_dst_subfolder_spec = :plug_ins
embed.add_file_reference(widget.product_reference).settings = { 'ATTRIBUTES' => ['RemoveHeaderOnCopy'] }

project.save

scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.set_launch_target(target)
scheme.save_as(path, 'LongView', true)
puts "wrote #{path}"
