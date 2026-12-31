import type { ExpoConfig } from 'expo/config';
import { withEntitlementsPlist } from 'expo/config-plugins';

const appId = process.env.APP_ID ?? 'com.snaptalk.app';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
// A free Apple account cannot sign an app that has Sign in with Apple. Set APPLE_SIGN_IN=false for such a test build.
const appleSignIn = process.env.APPLE_SIGN_IN !== 'false';
const locationReason =
  'Snaptalk uses your location to show who is nearby and to group your post with others in the same place. Other people only see an approximate pin.';

const config: ExpoConfig = {
  name: 'Snaptalk',
  slug: 'snaptalk',
  scheme: 'snaptalk',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: appId,
    usesAppleSignIn: appleSignIn,
    config: { usesNonExemptEncryption: false },
  },
  android: {
    package: appId,
    adaptiveIcon: { backgroundColor: '#FFC629', foregroundImage: './assets/android-icon-foreground.png' },
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png', name: 'Snaptalk', themeColor: '#161B33' },
  plugins: [
    'expo-router',
    'expo-font',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-apple-authentication',
    '@maplibre/maplibre-react-native',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: '#FFC629' }],
    ['expo-location', {
      locationWhenInUsePermission: locationReason,
      locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false,
      motionUsagePermission: false,
      locationFullAccuracyPermission: false,
    }],
    ['expo-image-picker', { photosPermission: 'Snaptalk uses your photos so you can choose a profile picture.', cameraPermission: false, microphonePermission: false }],
    // The native Google button needs the iOS client id, reversed, as a URL scheme.
    ...(iosClientId
      ? [['@react-native-google-signin/google-signin', { iosUrlScheme: iosClientId.split('.').reverse().join('.') }] as [string, any]]
      : []),
  ],
  extra: process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {},
};
// Expo adds the Apple sign-in permission whenever the package is installed, so a build without it has to take it out again.
export default appleSignIn
  ? config
  : withEntitlementsPlist(config, (c) => {
      delete c.modResults['com.apple.developer.applesignin'];
      return c;
    });
