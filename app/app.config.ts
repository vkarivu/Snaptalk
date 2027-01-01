import type { ExpoConfig } from 'expo/config';
import { withEntitlementsPlist } from 'expo/config-plugins';
import { name as appName } from './app-name.json';

const appId = process.env.APP_ID ?? 'com.snaptalk.app';
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
// A free Apple account cannot sign an app that has Sign in with Apple. Set APPLE_SIGN_IN=false for such a test build.
const appleSignIn = process.env.APPLE_SIGN_IN !== 'false';
// Lets a test phone reach a server on a computer in the same Wi-Fi over plain http. Never set this for a store build.
const localServer = process.env.LOCAL_SERVER === 'true';
const plainHttp = { NSExceptionAllowsInsecureHTTPLoads: true };
const locationReason =
  `${appName} uses your location to show who is nearby and to group your post with others in the same place. Other people only see an approximate pin.`;

const config: ExpoConfig = {
  name: appName,
  slug: 'cotopic',
  scheme: 'cotopic',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    supportsTablet: true,
    bundleIdentifier: appId,
    // Apple wants a new number for every upload.
    buildNumber: process.env.BUILD_NUMBER ?? '1',
    usesAppleSignIn: appleSignIn,
    // Needs a paid Apple account as well, so the same test build goes without it. The age check then finds no answer.
    ...(appleSignIn && { entitlements: { 'com.apple.developer.declared-age-range': true } }),
    config: { usesNonExemptEncryption: false },
    ...(localServer && {
      infoPlist: {
        NSLocalNetworkUsageDescription: `This test version of ${appName} connects to the ${appName} server on your computer.`,
        NSAppTransportSecurity: {
          NSAllowsArbitraryLoads: false,
          NSAllowsLocalNetworking: true, // names that end in .local
          // iOS 17 and newer also want each private address range by name.
          NSExceptionDomains: { '10.0.0.0/8': plainHttp, '172.16.0.0/12': plainHttp, '192.168.0.0/16': plainHttp },
        },
      },
    }),
  },
  android: {
    package: appId,
    adaptiveIcon: { backgroundColor: '#FFC629', foregroundImage: './assets/android-icon-foreground.png' },
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png', name: appName, themeColor: '#161B33' },
  plugins: [
    'expo-router',
    'expo-font',
    ['expo-secure-store', { faceIDPermission: false }],
    'expo-apple-authentication',
    // Android blocks plain http unless allowed.
    ...(localServer ? [['expo-build-properties', { android: { usesCleartextTraffic: true } }] as [string, any]] : []),
    '@maplibre/maplibre-react-native',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: '#FFC629' }],
    ['expo-location', {
      locationWhenInUsePermission: locationReason,
      locationAlwaysAndWhenInUsePermission: false,
      locationAlwaysPermission: false,
      motionUsagePermission: false,
      locationFullAccuracyPermission: false,
    }],
    ['expo-image-picker', { photosPermission: `${appName} uses your photos so you can choose a profile picture.`, cameraPermission: false, microphonePermission: false }],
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
