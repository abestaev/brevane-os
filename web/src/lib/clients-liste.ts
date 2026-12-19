import { q } from "./db";
import { AUJOURDHUI } from "./fmt";

export type VueKey = "propositions" | "renouvellements" | "grands" | "lyon" | "tous";
export type SiteKey = "ALL" | "IDF" | "LYO";
export const VUE_KEYS: VueKey[] = ["propositions", "renouvellements", "grands", "lyon", "tous"];
export const SITES: Record<SiteKey, { label: string; sql: string | null }> = {
  ALL: { label: "Consolidé", sql: null }, IDF: { label: "Paris", sql: "Gennevilliers" }, LYO: { label: "Lyon", sql: "Vénissieux" },
};
export const PAR_PAGE = 20;

// 2026 contract price list, transcribed from data/documents/conditions_contrats_2026.md. Prices are computed here, never by the LLM.
export const FORMULES = {
  Essentiel: { base: 480, parEq: 60, couverture: "1 visite préventive par an, déplacement de dépannage inclus, main-d'œuvre et pièces facturées, intervention garantie sous 48 h ouvrées, contrôle d'étanchéité réglementaire inclus" },
  Confort: { base: 890, parEq: 110, couverture: "2 visites préventives par an, déplacement et main-d'œuvre de dépannage inclus, pièces facturées, intervention garantie sous 24 h ouvrées, contrôle d'étanchéité réglementaire inclus" },
  Premium: { base: 1450, parEq: 190, couverture: "2 visites préventives par an, déplacement, main-d'œuvre et pièces de dépannage inclus, intervention garantie sous 4 h en priorité 1, contrôle d'étanchéité réglementaire inclus, portail client" },
} as const;
export type FormuleKey = keyof typeof FORMULES;
export const prixFormule = (f: FormuleKey, nbEq: number) => FORMULES[f].base + FORMULES[f].parEq * nbEq;

export type Compte = {
  client_ref: string; nom: string; enseigne: string | null; segment: string | null; ville: string | null; site: string; source: string | null; email: string | null;
  contrat_id: string | null; formule: FormuleKey | null; statut: string | null; reconduction: string | null; prix_annuel_ht: number | null;
  nb_eq_contrat: number | null; date_fin: string | null;
  pannes: number; derniere_panne: string | null; commercial: string | null; poste: string | null;
  fact_interv: number; nb_interv: number; echu: number; nb_echu: number; nb_eq: number;
  /** What Lise can prepare for this account, from its real state (null = nothing to do). */
  action: "proposition" | "renouvellement" | null;
  /** 2026 list price of the contract Lise would offer (Confort for a proposal, same formula for a renewal). */
  tarif: number | null;
};
type Row = Omit<Compte, "action" | "tarif">;

// One row per client with everything the board shows. $1 = the data room's "today".
const BASE = `with dep as (
    select client_ref, sum(montant_ht)::float as ht, count(*)::int as nb from factures
    where nature = 'intervention' and date_facture > $1::date - interval '12 months' and date_facture <= $1::date group by 1),
  ech as (
    select client_ref, sum(montant_ttc)::float as ttc, count(*)::int as nb from factures
    where date_reglement is null and date_echeance < $1::date group by 1),
  eq as (select client_ref, count(*)::int as n from equipements group by 1),
  base as (
    select c.client_ref, c.nom, c.enseigne, c.segment, c.ville, c.site, c.source, c.email,
      k.contrat_id, k.formule, k.statut, k.reconduction, k.prix_annuel_ht::float as prix_annuel_ht,
      k.nb_equipements::int as nb_eq_contrat, k.date_fin::text as date_fin,
      coalesce(p.pannes_12m, 0)::int as pannes, p.derniere_panne::text as derniere_panne,
      case when s.matricule is null then null else s.prenom || ' ' || s.nom end as commercial, s.poste,
      coalesce(dep.ht, 0)::float as fact_interv, coalesce(dep.nb, 0)::int as nb_interv,
      coalesce(ech.ttc, 0)::float as echu, coalesce(ech.nb, 0)::int as nb_echu, coalesce(eq.n, 0)::int as nb_eq
    from clients c
    left join contrats k on k.client_ref = c.client_ref
    left join client_pannes p on p.client_ref = c.client_ref
    left join client_commercial cc on cc.client_ref = c.client_ref
    left join salaries s on s.matricule = cc.commercial
    left join dep on dep.client_ref = c.client_ref
    left join ech on ech.client_ref = c.client_ref
    left join eq on eq.client_ref = c.client_ref)`;

// Saved views are real filters over `base` (static SQL, never built from user input).
const PRED: Record<VueKey, string> = {
  propositions: "contrat_id is null and pannes >= 3",
  renouvellements: "statut = 'échu non renouvelé'",
  grands: "poste = 'Responsable grands comptes'",
  lyon: "site = 'Vénissieux' and statut is distinct from 'actif'",
  tous: "true",
};
const ORDER: Record<VueKey, string> = {
  propositions: "fact_interv desc, pannes desc, client_ref",
  renouvellements: "date_fin desc nulls last, prix_annuel_ht desc, client_ref",
  grands: "echu desc, pannes desc, nom, client_ref",
  lyon: "pannes desc, nom, client_ref",
  tous: "nom, client_ref",
};
// $2 = site (null = both agencies). The « Lyon » view carries its own agency, so the selector does not apply to it.
const SITE = "($2::text is null or site = $2)";
const siteDe = (vue: VueKey) => (vue === "lyon" ? "true" : SITE);
const CHERCHE = "($3 = '' or nom ilike '%' || $3 || '%' or ville ilike '%' || $3 || '%' or enseigne ilike '%' || $3 || '%' or client_ref ilike $3)";

function enrichir(r: Row): Compte {
  const prop = !r.contrat_id && r.pannes >= 3, ren = r.statut === "échu non renouvelé";
  const nb = ren ? r.nb_eq_contrat || r.nb_eq : r.nb_eq;
  const f: FormuleKey | null = prop ? "Confort" : ren ? r.formule : null;
  return { ...r, action: prop ? "proposition" : ren ? "renouvellement" : null, tarif: f && nb > 0 ? prixFormule(f, nb) : null };
}

export type ClientsListe = {
  vue: VueKey; site: SiteKey; q: string; page: number; pages: number; parPage: number; total: number;
  counts: Record<VueKey, number>; rows: Compte[];
};

/** Server-side filtered and paginated list of accounts: never more than PAR_PAGE rows leave the database. */
export async function getClientsListe(o: { vue: VueKey; site: SiteKey; page: number; q: string }): Promise<ClientsListe> {
  const site = SITES[o.site].sql, cherche = o.q.replace(/[%_\\]/g, "").trim().slice(0, 60);
  const [c] = await q<Record<VueKey | "total", number>>(
    `${BASE} select ${VUE_KEYS.map((v) => `count(*) filter (where ${PRED[v]} and ${siteDe(v)})::int as ${v}`).join(", ")},
      count(*) filter (where ${PRED[o.vue]} and ${siteDe(o.vue)} and ${CHERCHE})::int as total from base`, [AUJOURDHUI, site, cherche]);
  const pages = Math.max(1, Math.ceil(c.total / PAR_PAGE)), page = Math.min(Math.max(1, o.page), pages);
  const rows = await q<Row>(
    `${BASE} select * from base where ${PRED[o.vue]} and ${SITE} and ${CHERCHE} order by ${ORDER[o.vue]} limit $4 offset $5`,
    [AUJOURDHUI, o.vue === "lyon" ? null : site, cherche, PAR_PAGE, (page - 1) * PAR_PAGE]);
  const { total, ...counts } = c;
  return { vue: o.vue, site: o.site, q: cherche, page, pages, parPage: PAR_PAGE, total, counts, rows: rows.map(enrichir) };
}

/** One account with the same figures as the list (used to build Lise's prompt). */
export async function getCompte(ref: string): Promise<Compte | null> {
  const [r] = await q<Row>(`${BASE} select * from base where client_ref = $2`, [AUJOURDHUI, ref]);
  return r ? enrichir(r) : null;
}
