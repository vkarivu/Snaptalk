import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'snaptalk.token';
const web = Platform.OS === 'web';
export const loadToken = async () => (web ? localStorage.getItem(KEY) : SecureStore.getItemAsync(KEY));
export const saveToken = async (t: string | null) => {
  if (web) t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY);
  else if (t) await SecureStore.setItemAsync(KEY, t);
  else await SecureStore.deleteItemAsync(KEY);
};
