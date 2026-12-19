import { cache } from "react";
import { q } from "./db";
import { AUJOURDHUI } from "./fmt";

export type ScopeKey = "ALL" | "IDF" | "LYO";
export type Debtor = {
  client_ref: string; nom: string; site: string; email: string | null; telephone: string | null;
  nb: number; du_ttc: number; retard_max: number; relances: number; relances_max: number; recent: boolean;
};
export type Scope = {
  label: string; nFact: number; unpaid: number; nInv: number; echu: number; plus180: number;
  aging: { v: number; nb: number }[]; zeroNb: number; zeroV: number; months: { ym: string; f: number; e: number }[];
  nDebiteurs: number; top: Debtor[]; bloque: Debtor | null; aRelancer: Debtor[];
};
export type Finance = { scopes: Record<ScopeKey, Scope>; nClients: number; rel: { n: number; montant: number } };

const SITES: Record<Exclude<ScopeKey, "ALL">, string> = { IDF: "Gennevilliers", LYO: "Vénissieux" };
const LABEL: Record<ScopeKey, string> = { ALL: "Paris et Lyon", IDF: "Paris", LYO: "Lyon" };
const TTC = "coalesce(montant_ttc, montant_ht*1.2)";

// The 12 full months before the export date (Dec 2025 → Nov 2026).
function last12(): string[] {
  const [y, m] = AUJOURDHUI.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - 12 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

/** Everything the Finance dashboard shows, for the three scopes, from Sage (Paris) + EBP (Lyon) invoices. Deduped per request. */
export const getFinance = cache(async (): Promise<Finance> => {
  const yms = last12();
  const [aging, sites, months, debtors, [rel], [cli]] = await Promise.all([
    q<{ site: string; b: number; nb: number; v: number }>(`
      select site, case when date_echeance >= $1::date then 0 when $1::date - date_echeance <= 30 then 1
          when $1::date - date_echeance <= 60 then 2 when $1::date - date_echeance <= 90 then 3
          when $1::date - date_echeance <= 180 then 4 else 5 end as b,
        count(*)::int as nb, sum(${TTC})::float as v
      from factures where date_reglement is null group by 1, 2`, [AUJOURDHUI]),
    q<{ site: string; n_fact: number; zero_nb: number; zero_v: number }>(`
      select site, count(*)::int as n_fact,
        count(*) filter (where date_reglement is null and $1::date - date_echeance > 30 and nb_relances = 0)::int as zero_nb,
        coalesce(sum(${TTC}) filter (where date_reglement is null and $1::date - date_echeance > 30 and nb_relances = 0), 0)::float as zero_v
      from factures group by 1`, [AUJOURDHUI]),
    q<{ site: string; ym: string; f: number; e: number }>(`
      select site, to_char(m, 'YYYY-MM') as ym, sum(f)::float as f, sum(e)::float as e from (
        select site, date_trunc('month', date_facture) as m, ${TTC} as f, 0 as e from factures
          where date_facture >= $1::date - interval '12 months' and date_facture < $1::date
        union all
        select site, date_trunc('month', date_reglement), 0, ${TTC} from factures
          where date_reglement >= $1::date - interval '12 months' and date_reglement < $1::date) x
      group by 1, 2`, [AUJOURDHUI]),
    q<Debtor>(`
      with du as (
        select client_ref, count(*)::int as nb, sum(${TTC})::float as du_ttc, max($1::date - date_echeance)::int as retard_max,
          sum(nb_relances)::int as relances, max(nb_relances)::int as relances_max
        from factures where date_reglement is null and date_echeance < $1::date group by 1)
      select du.*, c.nom, c.site, c.email, c.telephone,
        exists(select 1 from relances r where r.client_ref = du.client_ref and r.created_at > now() - interval '7 days') as recent
      from du join clients c using (client_ref) order by du_ttc desc`, [AUJOURDHUI]),
    q<{ n: number; montant: number }>(`select count(*)::int as n, coalesce(sum(montant_ttc), 0)::float as montant from relances`),
    q<{ n: number }>(`select count(*)::int as n from clients`),
  ]);

  const scope = (key: ScopeKey): Scope => {
    const inScope = <T extends { site: string }>(r: T) => key === "ALL" || r.site === SITES[key];
    const ag = Array.from({ length: 6 }, () => ({ v: 0, nb: 0 }));
    for (const r of aging.filter(inScope)) { ag[r.b].v += r.v; ag[r.b].nb += r.nb; }
    const st = sites.filter(inScope);
    const ms = months.filter(inScope);
    const ds = debtors.filter(inScope);
    const unpaid = ag.reduce((s, a) => s + a.v, 0);
    return {
      label: LABEL[key], nFact: st.reduce((s, r) => s + r.n_fact, 0), unpaid, nInv: ag.reduce((s, a) => s + a.nb, 0),
      echu: unpaid - ag[0].v, plus180: ag[5].v, aging: ag,
      zeroNb: st.reduce((s, r) => s + r.zero_nb, 0), zeroV: st.reduce((s, r) => s + r.zero_v, 0),
      months: yms.map((ym) => ({ ym, f: ms.filter((r) => r.ym === ym).reduce((s, r) => s + r.f, 0), e: ms.filter((r) => r.ym === ym).reduce((s, r) => s + r.e, 0) })),
      nDebiteurs: ds.length, top: ds.slice(0, 5),
      // A judgement call: a large, old debt that several reminders did not move.
      bloque: ds.find((d) => d.relances_max >= 3 && d.retard_max > 180 && !d.recent) ?? null,
      // Ready to validate: biggest accounts overdue for more than 30 days that nobody ever chased.
      aRelancer: ds.filter((d) => d.relances === 0 && d.retard_max > 30 && !d.recent).slice(0, 3),
    };
  };
  return { scopes: { ALL: scope("ALL"), IDF: scope("IDF"), LYO: scope("LYO") }, nClients: cli.n, rel };
});

/** Leaks that the loaded tables can measure directly. */
export async function fuites() {
  const [[c], [d]] = await Promise.all([
    q<{ n: number; eur: number }>(`select count(*)::int as n, coalesce(sum(prix_annuel_ht), 0)::float as eur from contrats
      where statut = 'échu non renouvelé' and reconduction = 'expresse'`),
    q<{ n: number; ht: number }>(`select count(*)::int as n, coalesce(sum(montant_ht), 0)::float as ht from devis_hist where statut = 'a_envoyer'`),
  ]);
  return { contrats: c, devis: d };
}
