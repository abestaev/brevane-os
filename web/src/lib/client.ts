import { q } from "./db";

export type FicheClient = {
  client: { client_ref: string; nom: string; segment: string | null; adresse: string | null; cp: string | null; ville: string | null;
    telephone: string | null; email: string | null; site: string };
  pannes_12m: number; derniere_panne: string | null;
  contrat: { contrat_id: string; formule: string; statut: string; prix_annuel_ht: number | null; date_fin: string | null } | null;
  equipements: { equipement_id: string; type: string; marque: string; modele: string; annee: string | null; sous_contrat: boolean }[];
  devis: { devis_id: string; date: string | null; objet: string | null; montant_ht: number | null; statut: string }[];
};

/** Fiche d'un client pour le commercial : parc, contrat le plus récent, pannes sur 12 mois, derniers devis. */
export async function ficheClient(ref: string): Promise<FicheClient | null> {
  const [client] = await q<FicheClient["client"]>(
    `select client_ref, nom, segment, adresse, cp, ville, telephone, email, site from clients where client_ref = $1`, [ref]);
  if (!client) return null;
  const [[p], [contrat], equipements, devis] = await Promise.all([
    q<{ pannes_12m: number; derniere_panne: string | null }>(
      `select pannes_12m, derniere_panne::text from client_pannes where client_ref = $1`, [ref]),
    q<NonNullable<FicheClient["contrat"]>>(
      `select contrat_id, formule, statut, prix_annuel_ht, date_fin::text from contrats where client_ref = $1
       order by (statut = 'actif') desc, date_debut desc limit 1`, [ref]),
    q<FicheClient["equipements"][number]>(
      `select e.equipement_id, e.type, e.marque, e.modele, extract(year from e.date_mise_en_service)::text as annee,
         exists (select 1 from contrats k where k.contrat_id = e.contrat_id and k.statut = 'actif') as sous_contrat
       from equipements e where e.client_ref = $1 order by e.date_mise_en_service nulls last`, [ref]),
    q<FicheClient["devis"][number]>(
      `select * from (
         select devis_id, created_at::date::text as date, objet, total_ht as montant_ht, 'transmis' as statut from app_devis where client_ref = $1
         union all
         select devis_id, coalesce(date_envoi, date_demande)::text, objet, montant_ht, statut from devis_hist where client_ref = $1
       ) d order by date desc nulls last limit 5`, [ref]),
  ]);
  return { client, pannes_12m: p?.pannes_12m ?? 0, derniere_panne: p?.derniere_panne ?? null, contrat: contrat ?? null, equipements, devis };
}

// ---------- Reconnaissance du client cité à l'oral

/** « Pausa Café Paris-18ème » -> ["pausa", "cafe", "paris", "18"] : sans accents, sans ponctuation, ordinaux réduits au nombre. */
function mots(s: string): string[] {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/(\d+)\s*(?:er|ere|e|eme|nd|nde)\b/g, "$1")
    .replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
}

export type Candidat = { client_ref: string; nom: string; ville: string | null; score: number };

/**
 * Cherche le client cité par le commercial : d'abord dans son portefeuille, puis dans toute la base.
 * Score = recouvrement des mots (2·communs / (cités + nom)). On ne tranche que si un client se détache nettement ;
 * sinon on renvoie les plus proches et c'est le commercial qui choisit.
 */
export async function trouverClient(cite: string, commercial: string | null, phrase = ""): Promise<{ client: Candidat | null; candidats: Candidat[] }> {
  const voulu = mots(cite);
  if (voulu.length === 0) return { client: null, candidats: [] };
  const classer = (rows: { client_ref: string; nom: string; ville: string | null }[]) =>
    rows.map((r) => {
      const nom = mots(r.nom);
      const reste = [...nom];
      let communs = 0;
      for (const m of voulu) { const i = reste.indexOf(m); if (i >= 0) { communs++; reste.splice(i, 1); } }
      return { ...r, score: (2 * communs) / (voulu.length + nom.length) };
    }).filter((c) => c.score >= 0.4).sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom));
  // Départage par la phrase entière : le nom extrait est parfois tronqué (« Résidence Bleue » pour « Cuisine centrale
  // Résidence Bleue »). On retient alors le candidat dont TOUS les mots figurent dans la phrase, s'il est le seul le plus long.
  const dits = mots(phrase);
  const parLaPhrase = (c: Candidat[]) => {
    const complets = c.filter((x) => mots(x.nom).every((m) => dits.includes(m)))
      .sort((a, b) => mots(b.nom).length - mots(a.nom).length);
    return complets[0] && (complets.length === 1 || mots(complets[0].nom).length > mots(complets[1].nom).length) ? complets[0] : null;
  };
  const net = (c: Candidat[]) =>
    c[0] && c[0].score >= 0.75 && (c.length === 1 || c[0].score - c[1].score >= 0.05) ? c[0] : parLaPhrase(c);

  let candidats: Candidat[] = [];
  if (commercial) {
    candidats = classer(await q(`select c.client_ref, c.nom, c.ville from client_commercial cc join clients c using (client_ref)
      where cc.commercial = $1`, [commercial]));
    const trouve = net(candidats);
    if (trouve) return { client: trouve, candidats: candidats.slice(0, 5) };
  }
  // Hors portefeuille : on ne charge que les clients dont le nom contient le mot le plus long cité.
  const cle = [...voulu].sort((a, b) => b.length - a.length)[0];
  const tous = classer(await q(`select client_ref, nom, ville from clients
    where translate(lower(nom), 'àâäéèêëîïôöùûüç', 'aaaeeeeiioouuuc') like '%' || $1 || '%' limit 800`, [cle]));
  const fusion = [...candidats, ...tous.filter((t) => !candidats.some((c) => c.client_ref === t.client_ref))]
    .sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom));
  return { client: net(fusion), candidats: fusion.slice(0, 5) };
}
