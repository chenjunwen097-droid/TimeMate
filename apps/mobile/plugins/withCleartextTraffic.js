// Applies `expo.android.usesCleartextTraffic` from app.json to the generated
// AndroidManifest <application> element. Release builds on Android 9+ block plain
// HTTP by default. The production API/media endpoints are HTTPS
// (api/media.mytimemateapp.com), so the flag stays false for release builds.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

function withCleartextTraffic(config) {
  const enabled = config.android?.usesCleartextTraffic === true;
  return withAndroidManifest(config, (manifestConfig) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      manifestConfig.modResults,
    );
    if (enabled) {
      application.$['android:usesCleartextTraffic'] = 'true';
    } else {
      delete application.$['android:usesCleartextTraffic'];
    }
    return manifestConfig;
  });
}

module.exports = withCleartextTraffic;
