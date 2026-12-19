import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// URL du backend : sur le web, l'app est servie par le backend lui-même (même origine) ;
// sur Android, URL lue au moment du build (EXPO_PUBLIC_API_URL), sinon la production.
const sameOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '';
export const DEFAULT_API_URL: string = (
  sameOrigin || process.env.EXPO_PUBLIC_API_URL || 'https://brevane-os-three.vercel.app'
).replace(/\/+$/, '');

const KEY_API = 'brevane.devis.apiUrl';
const KEY_USER = 'brevane.devis.commercial';
const pinKey = (matricule: string) => `brevane.devis.pin.${matricule}`;

let apiUrl = DEFAULT_API_URL;
export const getApiUrl = () => apiUrl;

export async function loadApiUrl(): Promise<string> {
  try {
    const v = await AsyncStorage.getItem(KEY_API);
    if (v) apiUrl = v.replace(/\/+$/, '');
  } catch {}
  return apiUrl;
}

export async function setApiUrl(url: string | null): Promise<void> {
  const clean = (url || '').trim().replace(/\/+$/, '');
  try {
    if (clean) {
      apiUrl = clean;
      await AsyncStorage.setItem(KEY_API, clean);
    } else {
      apiUrl = DEFAULT_API_URL;
      await AsyncStorage.removeItem(KEY_API);
    }
  } catch {}
}

export async function loadSavedUser<T>(): Promise<T | null> {
  try {
    const v = await AsyncStorage.getItem(KEY_USER);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export async function saveUser(user: object | null): Promise<void> {
  try {
    if (user) await AsyncStorage.setItem(KEY_USER, JSON.stringify(user));
    else await AsyncStorage.removeItem(KEY_USER);
  } catch {}
}

// Code PIN : verrou local de l'appareil, un code par commercial.
export async function loadPin(matricule: string): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(pinKey(matricule));
  } catch {
    return null;
  }
}

export async function savePin(matricule: string, pin: string): Promise<void> {
  await AsyncStorage.setItem(pinKey(matricule), pin);
}
