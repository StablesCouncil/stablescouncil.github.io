/*
 * The Stables web app is no longer hosted here (2026-10-19). Stables is one Android app: https://stablescouncil.org/#download
 * This file stays only so that older Android test builds, which read it to check for updates, still learn about the
 * current APK. Keep ANDROID_APK_UPDATE equal to releases/android-update.json at every release.
 */
window.STABLES_CONFIG = {
  ANDROID_APK_UPDATE: {
    /** SHA-256 and signer fingerprint are filled from the exact signed artifact before publication. */
    latestVersion: '0.0.14.161',
    versionCode: 14161,
    expectedPackageName: 'org.stablescouncil.stables',
    downloadUrl:
      'https://github.com/StablesCouncil/stables-app/releases/download/app-v0.0.14.161/Stables_v0.0.14.161.apk',
    sha256: '346e936008b16a45e4615f46c8dd82b77896117d993f9be646d5e577645cbf6c',
    signerSha256: 'dabb1b2a79b134b6008e6401735d649c140b51f2c4a83eb001b2ffdad5ce5dd4',
    releasesPageUrl: 'https://github.com/StablesCouncil/stables-app/releases',
    /** Dedicated immutable-shape metadata used by hardened standalone builds. */
    remoteManifestUrl: 'https://stablescouncil.org/releases/android-update.json',
    /** Live config the app fetches to detect newer APKs (standalone Android only). */
    remoteConfigUrl:
      'https://stablescouncil.org/dapp/3-test/assets/config/runtime-config.js'
  },
};
