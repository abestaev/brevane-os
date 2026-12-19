import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// URL du backend : sur le web, l'app est servie par le backend lui-même (même origine) ;
// sur Android, URL lue au moment du build (EXPO_PUBLIC_API_URL), sinon valeur par défaut.
const sameOrigin = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : '';
export const DEFAULT_API_URL: string = (
  sameOrigin || process.env.EXPO_PUBLIC_API_URL || 'https://brevane-os-three.vercel.app'
).replace(/\/+$/, '');

const KEY_API = 'brevane.apiUrl';
const KEY_TECH = 'brevane.tech';

let apiUrl = DEFAULT_API_URL;

export function getApiUrl(): string {
  return apiUrl;
}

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

export async function loadSavedTech<T>(): Promise<T | null> {
  try {
    const v = await AsyncStorage.getItem(KEY_TECH);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export async function saveTech(tech: object | null): Promise<void> {
  try {
    if (tech) await AsyncStorage.setItem(KEY_TECH, JSON.stringify(tech));
    else await AsyncStorage.removeItem(KEY_TECH);
  } catch {}
}

// ---- Code PIN (verrou local de l'appareil, un code par technicien) ----
const pinKey = (matricule: string) => `brevane.pin.${matricule}`;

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
