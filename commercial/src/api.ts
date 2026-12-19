import { Platform } from 'react-native';
import { getApiUrl } from './config';

export type Commercial = {
  matricule: string;
  prenom: string;
  nom: string;
  site: string;
  poste: string;
  nb_clients: number;
  nb_prospects: number;
};

export type ClientLigne = {
  client_ref: string;
  nom: string;
  ville: string | null;
  segment: string | null;
  pannes_12m: number;
  contrat: string | null;
  nb_equipements: number;
};

export type Fiche = {
  client: {
    client_ref: string;
    nom: string;
    segment: string | null;
    adresse: string | null;
    cp: string | null;
    ville: string | null;
    telephone: string | null;
    email: string | null;
    site: string;
  };
  pannes_12m: number;
  derniere_panne: string | null;
  contrat: { contrat_id: string; formule: string; statut: string; prix_annuel_ht: number | null; date_fin: string | null } | null;
  equipements: { equipement_id: string; type: string; marque: string; modele: string; annee: string | null; sous_contrat: boolean }[];
  devis: { devis_id: string; date: string | null; objet: string | null; montant_ht: number | null; statut: string }[];
};

export type Ligne = {
  libelle: string;
  ref: string | null;
  quantite: number;
  prix_unitaire_ht: number;
  total_ht: number;
  remisable?: boolean;
  remise?: boolean;
  /** Quantité non modifiable (forfait annuel d'un contrat). */
  fixe?: boolean;
};

export type Devis = {
  objet: string;
  type: string;
  formule: string | null;
  remise_max: number;
  remise_pct: number;
  regle: string;
  lignes: Ligne[];
  total_ht: number;
  tva: number;
  total_ttc: number;
};

export type ClientCourt = { client_ref: string; nom: string; ville: string | null };

export type DevisReponse = {
  transcript: string;
  resume: string;
  devis: Devis;
  client: ClientCourt;
  /** Vrai quand le client a été reconnu dans la dictée (devis lancé sans client). */
  client_detecte: boolean;
};

/** Le serveur n'a pas pu trancher : le commercial choisit le client, puis on rechiffre avec le même texte. */
export type ClientAChoisir = {
  transcript: string;
  client_a_choisir: true;
  client_cite: string | null;
  candidats: ClientCourt[];
};

export type DevisEnvoye = {
  devis_id: string;
  created_at: string;
  client_nom: string | null;
  objet: string | null;
  total_ht: number | null;
};

export type Saisie = { kind: 'audio'; uri: string } | { kind: 'text'; text: string };

export class ApiError extends Error {}

function lire<T>(status: number, texte: string): T {
  let body: any = null;
  try {
    body = texte ? JSON.parse(texte) : null;
  } catch {
    body = null;
  }
  if (status < 200 || status >= 300) {
    const detail = body && (body.error || body.message || body.detail);
    // Les erreurs 400 du serveur sont des consignes pour l'utilisateur : on les affiche telles quelles.
    throw new ApiError(
      typeof detail === 'string' && detail
        ? status === 400
          ? detail
          : `Erreur du serveur : ${detail}`
        : `Erreur du serveur (code ${status}).`
    );
  }
  if (body === null) throw new ApiError('Réponse du serveur illisible.');
  return body as T;
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 30000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(getApiUrl() + path, { ...init, signal: ctrl.signal });
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new ApiError('Le serveur met trop de temps à répondre.');
    console.warn('[api] échec', init.method || 'GET', path, e?.name, e?.message);
    throw new ApiError('Pas de connexion au serveur. Vérifiez le réseau.');
  } finally {
    clearTimeout(timer);
  }
  return lire<T>(res.status, await res.text());
}

/** Envoi multipart natif d'un fichier local : le fetch d'Expo ne sait pas joindre un fichier désigné par son chemin. */
function upload<T>(path: string, form: FormData, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', getApiUrl() + path);
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      try {
        resolve(lire<T>(xhr.status, xhr.responseText));
      } catch (e) {
        reject(e);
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

const enc = encodeURIComponent;

export const getCommerciaux = () => request<Commercial[]>('/api/commerciaux');

export const getPortefeuille = (commercial: string, vue: 'prospects' | 'tous', q: string) =>
  request<ClientLigne[]>(`/api/portefeuille?commercial=${enc(commercial)}&vue=${vue}&q=${enc(q)}`);

export const getFiche = (ref: string) => request<Fiche>(`/api/client?ref=${enc(ref)}`);

export const getMesDevis = (commercial: string) => request<DevisEnvoye[]>(`/api/devis?auteur=${enc(commercial)}`);

export async function preparerDevis(
  saisie: Saisie,
  qui: { client_ref?: string; commercial: string }
): Promise<DevisReponse | ClientAChoisir> {
  const form = new FormData();
  if (qui.client_ref) form.append('client_ref', qui.client_ref);
  form.append('commercial', qui.commercial);
  if (saisie.kind === 'text') {
    form.append('text', saisie.text);
  } else if (Platform.OS === 'web') {
    const blob = await (await fetch(saisie.uri)).blob();
    const type = blob.type || 'audio/webm';
    const ext = type.includes('mp4') || type.includes('m4a') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    form.append('audio', blob, `note.${ext}`);
  } else {
    const ext = saisie.uri.split('.').pop() || 'm4a';
    form.append('audio', { uri: saisie.uri, name: `note.${ext}`, type: ext === 'm4a' ? 'audio/m4a' : `audio/${ext}` } as any);
    return upload<DevisReponse | ClientAChoisir>('/api/devis-commercial', form, 120000);
  }
  return request<DevisReponse | ClientAChoisir>('/api/devis-commercial', { method: 'POST', body: form }, 120000);
}

export type ComplementReponse = { transcript: string; resume: string; ajouts: string[]; devis: Devis };

/** Complète un devis déjà chiffré, à la voix ou au clavier ; le serveur ajoute les éléments aux prix des règles. */
export async function completerDevis(saisie: Saisie, client_ref: string, devis: Devis): Promise<ComplementReponse> {
  const form = new FormData();
  form.append('client_ref', client_ref);
  form.append('devis', JSON.stringify(devis));
  if (saisie.kind === 'text') {
    form.append('text', saisie.text);
  } else if (Platform.OS === 'web') {
    const blob = await (await fetch(saisie.uri)).blob();
    const type = blob.type || 'audio/webm';
    const ext = type.includes('mp4') || type.includes('m4a') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
    form.append('audio', blob, `note.${ext}`);
  } else {
    const ext = saisie.uri.split('.').pop() || 'm4a';
    form.append('audio', { uri: saisie.uri, name: `note.${ext}`, type: ext === 'm4a' ? 'audio/m4a' : `audio/${ext}` } as any);
    return upload<ComplementReponse>('/api/devis-complement', form, 120000);
  }
  return request<ComplementReponse>('/api/devis-complement', { method: 'POST', body: form }, 120000);
}

export function envoyerDevis(p: { client_ref: string; commercial: string; transcript: string; devis: Devis }) {
  return request<{ devis_id: string }>('/api/devis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...p, devis: { ...p.devis, source: 'commercial' } }),
  });
}

// ---- Utilitaires ----
export function euros(n: number | null | undefined, decimales = true): string {
  const v = typeof n === 'number' && isFinite(n) ? n : 0;
  const [i, d] = Math.abs(v).toFixed(2).split('.');
  const entier = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${v < 0 ? '−' : ''}${entier}${decimales ? ',' + d : ''} €`;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Même calcul que le serveur (web/src/lib/commerce.ts) : la remise suit les lignes « remisables ». */
export function chiffrer(devis: Devis, lignes: Ligne[], remisePct: number): Devis {
  const pct = Math.min(devis.remise_max, Math.max(0, Math.round(remisePct || 0)));
  const ls = lignes.filter((l) => !l.remise).map((l) => ({ ...l, total_ht: r2(l.quantite * l.prix_unitaire_ht) }));
  const base = ls.filter((l) => l.remisable).reduce((s, l) => s + l.total_ht, 0);
  if (pct > 0 && base > 0) {
    const m = -r2((base * pct) / 100);
    ls.push({ libelle: `Remise commerciale ${pct} %`, ref: null, quantite: 1, prix_unitaire_ht: m, total_ht: m, remise: true });
  }
  const ht = r2(ls.reduce((s, l) => s + l.total_ht, 0));
  return { ...devis, lignes: ls, remise_pct: pct, total_ht: ht, tva: r2(ht * 0.2), total_ttc: r2(ht * 1.2) };
}

export function initiales(prenom: string, nom: string): string {
  return `${(prenom || '').charAt(0)}${(nom || '').charAt(0)}`.toUpperCase();
}
