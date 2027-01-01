import { getRequiredRegulatoryFeaturesAsync, isEligibleForAgeFeaturesAsync, requestAgeRangeAsync, requestAgeSignalsAccessAsync } from 'expo-age-range';
import { Platform } from 'react-native';

export type AgeAnswer = 'ok' | 'minor' | 'verify';

/**
 * Asks the phone for the age range that the App Store or Google Play already knows, as some US states require.
 * The answer stays on the phone and is used only to keep minors out. Google and Apple forbid other uses.
 * No answer counts as ok: the store limits the app to adults, and the person confirmed it when signing in.
 */
export async function askAge(): Promise<AgeAnswer> {
  try {
    if (Platform.OS === 'web') return 'ok';
    if (Platform.OS === 'android') {
      const access = await requestAgeSignalsAccessAsync();
      if (access === 'VERIFICATION_REQUIRED') return 'verify';
      if (access !== 'SHARED') return 'ok';
    } else {
      // Only where a law asks for it, so nobody else sees Apple's question. Older iPhones answer null.
      const required = (await getRequiredRegulatoryFeaturesAsync())?.includes('declaredAgeRangeRequired') ?? false;
      if (!required && (await isEligibleForAgeFeaturesAsync()) !== true) return 'ok';
    }
    const { upperBound } = await requestAgeRangeAsync({ threshold1: 18 });
    // Google answers 13 to 15, 16 to 17 and so on. An adult has no upper limit, or one above 18.
    return upperBound !== null && upperBound <= 18 ? 'minor' : 'ok';
  } catch {
    return 'ok'; // Not installed from the store, no store account, offline, or the person chose not to share.
  }
}
