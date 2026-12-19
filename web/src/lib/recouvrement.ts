import { q } from "./db";
import { AUJOURDHUI } from "./fmt";

export type ClientDu = {
  client_ref: string; nom: string; enseigne: string | null; site: string; telephone: string | null; email: string | null;
  nb: number; du_ttc: number; retard_max: number; relances: number; score: number; derniere_relance: string | null;
};

// Overdue = unpaid and past due date as of the export date. Priority score: amount weighted by age, discounted when
// the client was already chased recently in Brévane OS.
export async function clientsDus(site?: string, limit = 80) {
  return q<ClientDu>(`
    with du as (
      select f.client_ref, count(*)::int as nb, sum(coalesce(f.montant_ttc, f.montant_ht*1.2)) as du_ttc,
        max($1::date - f.date_echeance)::int as retard_max, sum(f.nb_relances)::int as relances
      from factures f
      where f.date_reglement is null and f.date_echeance < $1::date and ($2::text is null or f.site = $2)
      group by 1)
    select du.*, c.nom, c.enseigne, c.site, c.telephone, c.email,
      round((du.du_ttc * (1 + least(du.retard_max, 365) / 60.0))::numeric, 0)::float as score,
      (select max(created_at)::text from relances r where r.client_ref = du.client_ref) as derniere_relance
    from du join clients c using (client_ref)
    order by score desc limit $3`, [AUJOURDHUI, site ?? null, limit]);
}

export async function kpis() {
  const [k] = await q<{ ouvert: number; echu: number; echu90: number; jamais_relancees: number; nb_echues: number; nb_clients: number }>(`
    select
      sum(coalesce(montant_ttc, montant_ht*1.2)) filter (where date_reglement is null)::float as ouvert,
      sum(coalesce(montant_ttc, montant_ht*1.2)) filter (where date_reglement is null and date_echeance < $1::date)::float as echu,
      sum(coalesce(montant_ttc, montant_ht*1.2)) filter (where date_reglement is null and date_echeance < $1::date - 90)::float as echu90,
      count(*) filter (where date_reglement is null and date_echeance < $1::date and nb_relances = 0)::int as jamais_relancees,
      count(*) filter (where date_reglement is null and date_echeance < $1::date)::int as nb_echues,
      count(distinct client_ref) filter (where date_reglement is null and date_echeance < $1::date)::int as nb_clients
    from factures`, [AUJOURDHUI]);
  const [r] = await q<{ n: number; montant: number }>(`select count(*)::int as n, coalesce(sum(montant_ttc),0)::float as montant from relances`);
  return { ...k, relances_app: r.n, relances_montant: r.montant };
}

export async function enseignes(limit = 8) {
  return q<{ enseigne: string; nb_clients: number; nb: number; du_ttc: number }>(`
    select c.enseigne, count(distinct f.client_ref)::int as nb_clients, count(*)::int as nb,
      sum(coalesce(f.montant_ttc, f.montant_ht*1.2))::float as du_ttc
    from factures f join clients c using (client_ref)
    where f.date_reglement is null and f.date_echeance < $1::date and c.enseigne is not null
    group by 1 order by du_ttc desc limit $2`, [AUJOURDHUI, limit]);
}

export async function facturesDues(client_ref: string) {
  return q<{ numero: string; date_facture: string; date_echeance: string; montant_ttc: number; nature: string; nb_relances: number; retard: number }>(`
    select numero, date_facture::text, date_echeance::text, coalesce(montant_ttc, montant_ht*1.2)::float as montant_ttc, nature,
      nb_relances, ($2::date - date_echeance)::int as retard
    from factures where client_ref = $1 and date_reglement is null and date_echeance < $2::date order by date_echeance`,
    [client_ref, AUJOURDHUI]);
}

// ── Planche « Impayés » (Brévane OS) ──────────────────────────────────────────────────────────────────────────────
export type Compte = {
  c: string; n: string; v: string | null; s: "IDF" | "LYO"; email: string | null;
  d: number; k: number; r: number; st: number; nums: string;
  /** Three largest overdue invoices: [numero, ttc, days late, reminders already sent]. */
  f: [string, number, number, number][];
  q: { id: string; n: number; ht: number } | null; com: string | null; rel: string | null;
};
export type RelanceFaite = { id: number; le: string; controle: string; c: string; n: string; s: "IDF" | "LYO"; mt: number; nb: number; canal: string | null };
export type SansCompte = { s: "IDF" | "LYO"; nb: number; ttc: number };

/** Every overdue account, largest first. `st` = reminders already sent on its most-chased invoice, capped at 4. */
export async function comptesEchus() {
  return q<Compte>(`
    with f as (
      select client_ref, numero, coalesce(montant_ttc, montant_ht*1.2)::float as ttc, ($1::date - date_echeance)::int as retard, nb_relances,
        row_number() over (partition by client_ref order by coalesce(montant_ttc, montant_ht*1.2) desc, numero) as rn
      from factures where date_reglement is null and date_echeance < $1::date),
    du as (
      select client_ref, count(*)::int as k, sum(ttc)::float as d, max(retard)::int as r, least(max(nb_relances), 4)::int as st,
        string_agg(numero, ' ') as nums,
        json_agg(json_build_array(numero, ttc, retard, nb_relances) order by rn) filter (where rn <= 3) as f
      from f group by 1),
    dv as (select client_ref, count(*)::int as n, sum(montant_ht)::float as ht, min(devis_id) as id from devis_hist where statut = 'en_attente' group by 1)
    select du.client_ref as c, c.nom as n, c.ville as v, case when c.site = 'Vénissieux' then 'LYO' else 'IDF' end as s, c.email,
      du.d, du.k, du.r, du.st, du.nums, du.f,
      case when dv.n is null then null else json_build_object('id', dv.id, 'n', dv.n, 'ht', dv.ht) end as q, cc.commercial as com,
      (select max(created_at)::date::text from relances r where r.client_ref = du.client_ref) as rel
    from du join clients c using (client_ref) left join dv using (client_ref) left join client_commercial cc using (client_ref)
    order by du.d desc`, [AUJOURDHUI]);
}

/** Overdue invoices that no client account carries: they belong to the overdue total but cannot be chased from a file. */
export async function echuSansCompte() {
  return q<SansCompte>(`
    select case when f.site = 'Vénissieux' then 'LYO' else 'IDF' end as s, count(*)::int as nb, sum(coalesce(f.montant_ttc, f.montant_ht*1.2))::float as ttc
    from factures f left join clients c using (client_ref)
    where f.date_reglement is null and f.date_echeance < $1::date and c.client_ref is null group by 1`, [AUJOURDHUI]);
}

/** Reminders validated in the app, newest first, with the day the payment should be checked (the e-mail asks for 8 days). */
export async function relancesFaites(limit = 200) {
  return q<RelanceFaite>(`
    select r.id, r.created_at::date::text as le, (r.created_at + interval '8 days')::date::text as controle, r.client_ref as c,
      coalesce(c.nom, r.client_ref) as n, case when c.site = 'Vénissieux' then 'LYO' else 'IDF' end as s,
      coalesce(r.montant_ttc, 0)::float as mt, coalesce(cardinality(r.factures), 0)::int as nb, r.canal
    from relances r left join clients c using (client_ref) order by r.created_at desc limit $1`, [limit]);
}
