const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const legacyStartup = /#if os\(iOS\) \|\| os\(tvOS\)\s+window = UIWindow\(frame: UIScreen\.main\.bounds\)\s+factory\.startReactNative\(\s+withModuleName: "main",\s+in: window,\s+launchOptions: launchOptions\)\s+#endif/;

function updateAppDelegate(contents) {
  if (contents.includes('ExpoReactNativeFactoryProvider') && !contents.includes('factory.startReactNative(')) {
    return contents;
  }

  if (!contents.includes('class AppDelegate: ExpoAppDelegate {') || !legacyStartup.test(contents)) {
    throw new Error('Cannot migrate AppDelegate to the scene lifecycle: expected the Expo Swift app delegate template.');
  }

  return contents
    .replace('class AppDelegate: ExpoAppDelegate {', 'class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {')
    .replace(legacyStartup, '');
}

module.exports = function withIosSceneLifecycle(config) {
  config = withInfoPlist(config, (config) => {
    config.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: 'EXExpoAppSceneDelegate',
          },
        ],
      },
    };
    return config;
  });

  return withAppDelegate(config, (config) => {
    if (config.modResults.language !== 'swift') {
      throw new Error('The scene lifecycle plugin requires a Swift AppDelegate.');
    }
    config.modResults.contents = updateAppDelegate(config.modResults.contents);
    return config;
  });
};

module.exports.updateAppDelegate = updateAppDelegate;
