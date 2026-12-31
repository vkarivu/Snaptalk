import type { ExpoConfig } from 'expo/config';

const appId = process.env.APP_ID ?? 'com.snaptalk.app';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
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
    usesAppleSignIn: true,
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
    'expo-secure-store',
    'expo-apple-authentication',
    '@maplibre/maplibre-react-native',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: '#FFC629' }],
    ['expo-location', { locationWhenInUsePermission: locationReason }],
    ['expo-image-picker', { photosPermission: 'Snaptalk uses your photos so you can choose a profile picture.', cameraPermission: false, microphonePermission: false }],
    // The native Google button needs the iOS client id, reversed, as a URL scheme.
    ...(iosClientId
      ? [['@react-native-google-signin/google-signin', { iosUrlScheme: iosClientId.split('.').reverse().join('.') }] as [string, any]]
      : []),
  ],
  extra: process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {},
};
export default config;
