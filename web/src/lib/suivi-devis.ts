import { q } from "./db";
import { AUJOURDHUI } from "./fmt";
import { actions, type Action } from "./actions";

export type ScopeKey = "ALL" | "IDF" | "LYO";
const SCOPE_OF: Record<string, "IDF" | "LYO"> = { Gennevilliers: "IDF", "Vénissieux": "LYO" };

/** A quote that is still open in Sellsy (Paris) or EBP (Lyon): written but not sent, or sent and unanswered. */
export type DevisOuvert = {
  devis_id: string; s: "IDF" | "LYO"; client_ref: string; nom: string; ville: string | null; email: string | null;
  objet: string; montant_ht: number; date_demande: string; date_envoi: string | null; origine: string;
  statut: "a_envoyer" | "en_attente"; redacteur: string; intervention_liee: string | null;
  /** Days since the quote was sent, or since it was requested when it has not left yet. */
  age: number;
  du_ttc: number; nb_dues: number;
  /** Quote dictated in the field or sales app (table app_devis), waiting to be sent to the customer. */
  dicte?: boolean; transcript?: string | null;
};

/** Quotes dictated in the apps, shaped like open quotes: "to send", dated and aged from the real dictation day. */
const APP_OUVERTS = `
  select a.devis_id, coalesce(c.site, p.agence, 'Gennevilliers') as agence, a.client_ref, coalesce(c.nom, a.client_ref) as nom, c.enseigne, c.ville, c.email,
    coalesce(nullif(trim(a.objet), ''), 'Devis dicté') as objet, a.total_ht::float as montant_ht,
    (a.created_at at time zone 'Europe/Paris')::date::text as date_demande, null::text as date_envoi, 'dicte' as origine, 'a_envoyer' as statut,
    a.planif_id as intervention_liee, coalesce(nullif(trim(concat(s.prenom, ' ', s.nom)), ''), a.technicien, 'Le service commercial') as redacteur,
    greatest(0, (now() at time zone 'Europe/Paris')::date - (a.created_at at time zone 'Europe/Paris')::date)::int as age,
    coalesce(f.du, 0)::float as du_ttc, coalesce(f.nb, 0)::int as nb_dues, true as dicte, a.transcript
  from app_devis a
  left join clients c on c.client_ref = a.client_ref
  left join planif p on p.planif_id = a.planif_id
  left join salaries s on s.matricule = a.technicien
  left join (select client_ref, sum(montant_ttc) as du, count(*) as nb from factures
             where date_reglement is null and date_echeance < $1::date group by 1) f on f.client_ref = a.client_ref`;
export type Perf = {
  b: { l: string; n: number; acc: number }[];
  y: { l: string; n: number; ht: number }[];
  won: { n: number; ht: number };
};
export type Suivi = {
  open: DevisOuvert[]; perf: Record<ScopeKey, Perf>; journal: Record<string, Action>;
  total: number; maxAccept: number; depuis: string; nInterv: number; nApp: number; appHt: number; gagneDepuis: string;
};

const TRANCHES = ["0 à 2 jours", "3 à 5 jours", "6 à 10 jours", "11 à 20 jours", "Plus de 20 jours"];
const ISSUES: [string, string][] = [["accepte", "Acceptés"], ["refuse", "Refusés"], ["sans_reponse", "Sans réponse"]];
const vide = (): Perf => ({ b: TRANCHES.map((l) => ({ l, n: 0, acc: 0 })), y: ISSUES.map(([, l]) => ({ l, n: 0, ht: 0 })), won: { n: 0, ht: 0 } });

export const CLE_ETAT = (id: string) => `devis:etat:${id}`;

export async function getSuivi(): Promise<Suivi> {
  const [rows, dictes, tranches, issues, gagnes, [misc], journal] = await Promise.all([
    q<Omit<DevisOuvert, "s"> & { agence: string }>(
      `select d.devis_id, d.agence, d.client_ref, coalesce(c.nom, d.client_ref) as nom, c.ville, c.email, d.objet, d.montant_ht::float as montant_ht,
         d.date_demande::text as date_demande, d.date_envoi::text as date_envoi, d.origine, d.statut, d.intervention_liee,
         coalesce(nullif(trim(concat(s.prenom, ' ', s.nom)), ''), d.redige_par) as redacteur,
         ($1::date - coalesce(d.date_envoi, d.date_demande))::int as age,
         coalesce(f.du, 0)::float as du_ttc, coalesce(f.nb, 0)::int as nb_dues
       from devis_hist d
       left join clients c on c.client_ref = d.client_ref
       left join salaries s on s.matricule = d.redige_par
       left join (select client_ref, sum(montant_ttc) as du, count(*) as nb from factures
                  where date_reglement is null and date_echeance < $1::date group by 1) f on f.client_ref = d.client_ref
       where d.statut in ('a_envoyer', 'en_attente')
       order by d.montant_ht desc`, [AUJOURDHUI]),
    q<Omit<DevisOuvert, "s"> & { agence: string; enseigne: string | null }>(`${APP_OUVERTS} order by a.created_at desc limit 100`, [AUJOURDHUI]),
    q<{ agence: string; b: number; n: number; acc: number }>(
      `select agence, case when date_envoi - date_demande <= 2 then 0 when date_envoi - date_demande <= 5 then 1
           when date_envoi - date_demande <= 10 then 2 when date_envoi - date_demande <= 20 then 3 else 4 end as b,
         count(*)::int as n, (count(*) filter (where statut = 'accepte'))::int as acc
       from devis_hist where statut in ('accepte', 'refuse', 'sans_reponse') and date_envoi is not null group by 1, 2`),
    q<{ agence: string; statut: string; n: number; ht: number }>(
      `select agence, statut, count(*)::int as n, coalesce(sum(montant_ht), 0)::float as ht from devis_hist
       where statut in ('accepte', 'refuse', 'sans_reponse') and date_demande >= $1::date - interval '1 year' group by 1, 2`, [AUJOURDHUI]),
    q<{ agence: string; n: number; ht: number }>(
      `select agence, count(*)::int as n, coalesce(sum(montant_ht), 0)::float as ht from devis_hist
       where statut = 'accepte' and date_reponse >= date_trunc('month', $1::date - 1) group by 1`, [AUJOURDHUI]),
    q<{ total: number; max_accept: number; depuis: string; n_interv: number; n_app: number; app_ht: number; gagne_depuis: string }>(
      `select (select count(*) from devis_hist)::int as total,
         (select coalesce(max(date_reponse - date_envoi), 0) from devis_hist where statut = 'accepte')::int as max_accept,
         (select min(date_demande) from devis_hist)::text as depuis,
         (select count(*) from devis_hist where origine = 'intervention')::int as n_interv,
         (select count(*) from app_devis)::int as n_app, (select coalesce(sum(total_ht), 0) from app_devis)::float as app_ht,
         date_trunc('month', $1::date - 1)::date::text as gagne_depuis`, [AUJOURDHUI]),
    actions("devis:"),
  ]);

  const perf: Record<ScopeKey, Perf> = { ALL: vide(), IDF: vide(), LYO: vide() };
  const both = (agence: string) => [perf.ALL, perf[SCOPE_OF[agence] ?? "IDF"]];
  for (const t of tranches) for (const p of both(t.agence)) { p.b[t.b].n += t.n; p.b[t.b].acc += t.acc; }
  for (const r of issues) { const i = ISSUES.findIndex(([k]) => k === r.statut); if (i >= 0) for (const p of both(r.agence)) { p.y[i].n += r.n; p.y[i].ht += r.ht; } }
  for (const g of gagnes) for (const p of both(g.agence)) { p.won.n += g.n; p.won.ht += g.ht; }

  return {
    open: [...dictes.map(({ agence, enseigne: _e, ...d }) => ({ ...d, s: SCOPE_OF[agence] ?? "IDF" } as DevisOuvert)),
      ...rows.map(({ agence, ...d }) => ({ ...d, s: SCOPE_OF[agence] ?? "IDF" }))],
    perf, journal, total: misc.total, maxAccept: misc.max_accept, depuis: misc.depuis,
    nInterv: misc.n_interv, nApp: misc.n_app, appHt: misc.app_ht, gagneDepuis: misc.gagne_depuis,
  };
}

/** One quote with everything Mistral needs to draft the cover note or the follow-up. */
export async function devisPourBrouillon(devisId: string) {
  type B = {
    devis_id: string; agence: string; client_ref: string; nom: string; enseigne: string | null; objet: string; montant_ht: number;
    date_demande: string; date_envoi: string | null; statut: string; origine: string; intervention_liee: string | null; redacteur: string; age: number;
  };
  const [d] = devisId.startsWith("APP-D-") ? await q<B>(`${APP_OUVERTS} where a.devis_id = $2`, [AUJOURDHUI, devisId]) : await q<B>(
    `select d.devis_id, d.agence, d.client_ref, coalesce(c.nom, d.client_ref) as nom, c.enseigne, d.objet, d.montant_ht::float as montant_ht,
       d.date_demande::text as date_demande, d.date_envoi::text as date_envoi, d.statut, d.origine, d.intervention_liee,
       coalesce(nullif(trim(concat(s.prenom, ' ', s.nom)), ''), 'Le service commercial') as redacteur,
       ($2::date - coalesce(d.date_envoi, d.date_demande))::int as age
     from devis_hist d left join clients c on c.client_ref = d.client_ref left join salaries s on s.matricule = d.redige_par
     where d.devis_id = $1`, [devisId, AUJOURDHUI]);
  if (!d) return null;
  const [j] = await q<{ etat: string }>(`select etat from app_actions where cle = $1`, [CLE_ETAT(devisId)]);
  return { ...d, etatJournal: j?.etat ?? null };
}
