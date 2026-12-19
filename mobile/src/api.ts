import { Platform } from 'react-native';
import { getApiUrl } from './config';

export type Technicien = {
  matricule: string;
  prenom: string;
  nom: string;
  site: string;
  nb_jobs: number;
};

export type Equipement = { id: string; type: string; marque: string; modele: string };

export type Job = {
  planif_id: string;
  creneau: string;
  client_ref: string;
  client_nom: string;
  adresse: string;
  ville: string;
  lat: number | null;
  lon: number | null;
  equipement: Equipement | null;
  type: 'depannage' | 'revisite' | 'preventive' | string;
  type_label: string;
  priorite: string;
  statut: 'planifiee' | 'en_cours' | 'en_attente_piece' | string;
  statut_label: string;
  piece_attendue: string | null;
  notes_dispatch: string | null;
  contrat: { id: string; formule: string } | null;
};

export type Tournee = { technicien: Technicien; date: string; jobs: Job[] };

export type Ligne = {
  libelle: string;
  ref: string | null;
  quantite: number;
  prix_unitaire_ht: number;
  total_ht: number;
};

export type Facture = {
  lignes: Ligne[];
  total_ht: number;
  tva: number;
  total_ttc: number;
  regle?: string;
};

export type Devis = Facture & { objet: string };

export type Resultat = 'resolu' | 'piece_a_commander' | 'devis_a_faire' | 'non_resolu';

export type VoiceResponse = {
  transcript: string;
  resume: string;
  resultat: Resultat | string;
  facture: Facture | null;
  devis: Devis | null;
};

export class ApiError extends Error {}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 30000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(getApiUrl() + path, { ...init, signal: ctrl.signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      throw new ApiError('Le serveur met trop de temps à répondre.');
    }
    // Trace technique (visible dans logcat) pour diagnostiquer les échecs réseau.
    console.warn('[api] échec', init.method || 'GET', path, e?.name, e?.message);
    throw new ApiError('Pas de connexion au serveur. Vérifiez le réseau.');
  } finally {
    clearTimeout(timer);
  }
  let body: any = null;
  const txt = await res.text();
  try {
    body = txt ? JSON.parse(txt) : null;
  } catch {
    body = null;
  }
  if (!res.ok) {
    const detail = body && (body.error || body.message || body.detail);
    throw new ApiError(
      typeof detail === 'string' && detail
        ? `Erreur du serveur : ${detail}`
        : `Erreur du serveur (code ${res.status}).`
    );
  }
  if (body === null) throw new ApiError('Réponse du serveur illisible.');
  return body as T;
}

export function getTechniciens(): Promise<Technicien[]> {
  return request<Technicien[]>('/api/techniciens');
}

export function getTournee(tech: string, date: string): Promise<Tournee> {
  return request<Tournee>(
    `/api/tournee?tech=${encodeURIComponent(tech)}&date=${encodeURIComponent(date)}`
  );
}

export type VoiceInput =
  | { kind: 'audio'; uri: string; mimeType?: string }
  | { kind: 'text'; text: string };

export async function sendVoice(
  input: VoiceInput,
  planif_id: string,
  technicien: string
): Promise<VoiceResponse> {
  const form = new FormData();
  form.append('planif_id', planif_id);
  form.append('technicien', technicien);
  if (input.kind === 'text') {
    form.append('text', input.text);
  } else if (Platform.OS === 'web') {
    const blob = await (await fetch(input.uri)).blob();
    const type = blob.type || 'audio/webm';
    const ext = type.includes('mp4') || type.includes('m4a') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    form.append('audio', blob, `note.${ext}`);
  } else {
    const ext = input.uri.split('.').pop() || 'm4a';
    form.append('audio', {
      uri: input.uri,
      name: `note.${ext}`,
      type: ext === 'm4a' ? 'audio/m4a' : `audio/${ext}`,
    } as any);
  }
  // Sur mobile, le fetch d'Expo ne sait pas joindre un fichier désigné par son chemin
  // (« Unsupported FormDataPart implementation ») : l'audio part donc par XMLHttpRequest.
  if (input.kind === 'audio' && Platform.OS !== 'web') {
    return upload<VoiceResponse>('/api/voice', form, 120000);
  }
  return request<VoiceResponse>('/api/voice', { method: 'POST', body: form }, 120000);
}

/** Envoi multipart natif (fichier local) avec les mêmes messages d'erreur que `request`. */
function upload<T>(path: string, form: FormData, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', getApiUrl() + path);
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      let body: any = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        body = null;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        const detail = body && (body.error || body.message || body.detail);
        reject(
          new ApiError(
            typeof detail === 'string' && detail
              ? `Erreur du serveur : ${detail}`
              : `Erreur du serveur (code ${xhr.status}).`
          )
        );
      } else if (body === null) {
        reject(new ApiError('Réponse du serveur illisible.'));
      } else {
        resolve(body as T);
      }
    };
    xhr.ontimeout = () => reject(new ApiError('Le serveur met trop de temps à répondre.'));
    xhr.onerror = () => {
      console.warn('[api] échec envoi', path, xhr.status);
      reject(new ApiError('Pas de connexion au serveur. Vérifiez le réseau.'));
    };
    xhr.send(form);
  });
}

export type ComplementReponse = { transcript: string; resume: string; ajouts: string[]; facture: Facture };

/** Complète la facture en cours, à la voix ou au clavier : pièces et temps en plus, aux mêmes règles de prix. */
export async function completerFacture(input: VoiceInput, planif_id: string, facture: Facture): Promise<ComplementReponse> {
  const form = new FormData();
  form.append('planif_id', planif_id);
  form.append('facture', JSON.stringify(facture));
  if (input.kind === 'text') {
    form.append('text', input.text);
  } else if (Platform.OS === 'web') {
    const blob = await (await fetch(input.uri)).blob();
    const type = blob.type || 'audio/webm';
    const ext = type.includes('mp4') || type.includes('m4a') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    form.append('audio', blob, `note.${ext}`);
  } else {
    const ext = input.uri.split('.').pop() || 'm4a';
    form.append('audio', { uri: input.uri, name: `note.${ext}`, type: ext === 'm4a' ? 'audio/m4a' : `audio/${ext}` } as any);
    return upload<ComplementReponse>('/api/facture-complement', form, 120000);
  }
  return request<ComplementReponse>('/api/facture-complement', { method: 'POST', body: form }, 120000);
}

export function postFacture(p: {
  planif_id: string;
  technicien: string;
  transcript: string;
  facture: Facture;
}): Promise<{ numero: string }> {
  return request('/api/factures', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p),
  });
}

export function postDevis(p: {
  planif_id: string;
  technicien: string;
  transcript: string;
  devis: Devis;
}): Promise<{ devis_id: string }> {
  return request('/api/devis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(p),
  });
}

// ---- Utilitaires d'affichage ----
export function euros(n: number | null | undefined): string {
  const v = typeof n === 'number' && isFinite(n) ? n : 0;
  const [i, d] = Math.abs(v).toFixed(2).split('.');
  const withSpaces = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${v < 0 ? '-' : ''}${withSpaces},${d} €`;
}

export function recompute<T extends Facture>(f: T, lignes: Ligne[]): T {
  const ls = lignes.map((l) => ({
    ...l,
    total_ht: Math.round(l.quantite * l.prix_unitaire_ht * 100) / 100,
  }));
  const ht = Math.round(ls.reduce((s, l) => s + l.total_ht, 0) * 100) / 100;
  const tva = Math.round(ht * 0.2 * 100) / 100;
  return { ...f, lignes: ls, total_ht: ht, tva, total_ttc: Math.round((ht + tva) * 100) / 100 };
}

export function mapsDirectionsUrl(stops: { lat: number; lon: number }[]): string | null {
  if (!stops.length) return null;
  const dest = stops[stops.length - 1];
  let url = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${dest.lat},${dest.lon}`;
  const way = stops.slice(0, -1);
  if (way.length) {
    url += `&waypoints=${encodeURIComponent(way.map((s) => `${s.lat},${s.lon}`).join('|'))}`;
  }
  return url;
}
