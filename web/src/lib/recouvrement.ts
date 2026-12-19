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
