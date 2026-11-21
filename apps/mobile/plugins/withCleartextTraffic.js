// Applies `expo.android.usesCleartextTraffic` from app.json to the generated
// AndroidManifest <application> element. Release builds on Android 9+ block plain
// HTTP by default; TimeMate needs it while the API is reached via the public IP
// (http://47.115.148.30:8001). Set the flag to false once the HTTPS domain is live.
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
