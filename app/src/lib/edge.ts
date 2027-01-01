import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Space to keep free at the bottom of the screen. An iPhone asks for more than its home bar needs, so use a little less there. */
export function useBottomEdge() {
  const { bottom } = useSafeAreaInsets();
  return Platform.OS === 'ios' ? Math.max(0, bottom - 12) : bottom;
}
