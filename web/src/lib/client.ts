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
