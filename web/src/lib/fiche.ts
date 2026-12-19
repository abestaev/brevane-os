import { q } from "./db";
import { actions } from "./actions";
import { AUJOURDHUI, eur, int, dateFr } from "./fmt";

const TTC = "coalesce(montant_ttc, montant_ht*1.2)";
const NOM = (a: string) => `nullif(trim(concat(${a}.prenom, ' ', ${a}.nom)), '')`;
const TS = (c: string) => `to_char(${c} at time zone 'Europe/Paris', 'YYYY-MM-DD"T"HH24:MI:SS')`;

export type Kind = "Devis" | "Facture" | "Règlement" | "Relance" | "Intervention" | "Terrain" | "Note";
/** One line of the account timeline, already formatted on the server. `cle` is set on notes so they can be removed. */
export type Ev = { id: string; ts: string; d: string; k: Kind; t: string; s: string; m: string; cle?: string };
export type OpenTab = { client_ref: string; nom: string; pourquoi: string };
export type Nx = { t: string; s: string; href: string; hl: string };
export type Fiche = {
  ref: string; nom: string; agence: string; segment: string; ville: string; commercial: string | null;
  kpi: { l: string; v: string; s: string; c: string }[];
  nx: Nx; fait: string | null;
  ev: Ev[]; evNote: string;
  contact: [string, string, boolean][];
  contrat: [string, string][] | null; parc: string;
  dq: { o: string; sub: string; m: string }[];
  fx: { id: string; sub: string; m: string }[]; fxMore: string;
};

const PETITS = new Set(["de", "des", "du", "la", "le", "les", "et", "à", "au", "aux", "en", "sur", "chez"]);
/** EBP (Lyon) exports names in capitals; show them like the Sellsy ones. */
export function nice(s: string | null | undefined): string {
  if (!s) return "";
  if (s !== s.toUpperCase() || !/\p{Lu}{3}/u.test(s)) return s;
  return s.toLowerCase().split(" ").map((w, i) => (i > 0 && PETITS.has(w) ? w : w.replace(/(^|['’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()))).join(" ");
}
const pl = (n: number, mot: string) => `${int(n)} ${mot}${n > 1 ? "s" : ""}`;
const jour = (ts: string | null) => dateFr(ts ? ts.slice(0, 10) : null);
const NATURE: Record<string, string> = { contrat: "Contrat", intervention: "Intervention", reparation: "Réparation", vente_materiel: "Vente de matériel", acompte: "Acompte", installation: "Installation" };
const TYPE: Record<string, string> = { revisite: "Revisite", depannage: "Dépannage", preventive: "Visite préventive" };
const ETAT: Record<string, string> = { planifiee: "planifiée", en_cours: "en cours", en_attente_piece: "en attente de pièce" };

/** Accounts worth keeping open: the three largest overdue balances and the largest quote awaiting an answer. */
export async function ficheTabs(): Promise<OpenTab[]> {
  const rows = await q<{ client_ref: string; nom: string; du: number | null; nb: number | null; ht: number | null }>(`
    with du as (select client_ref, sum(${TTC})::float as du, count(*)::int as nb from factures
        where date_reglement is null and date_echeance < $1::date group by 1 order by 2 desc limit 3),
      dv as (select client_ref, montant_ht::float as ht from devis_hist where statut = 'en_attente' order by montant_ht desc limit 1)
    select c.client_ref, c.nom, du.du, du.nb, dv.ht from clients c
      left join du on du.client_ref = c.client_ref left join dv on dv.client_ref = c.client_ref
    where du.client_ref is not null or dv.client_ref is not null order by du.du desc nulls last`, [AUJOURDHUI]);
  return rows.map((r) => ({ client_ref: r.client_ref, nom: nice(r.nom),
    pourquoi: [r.du ? `${eur(r.du)} échus sur ${pl(r.nb ?? 0, "facture")}` : "", r.ht ? `devis de ${eur(r.ht)} HT en attente` : ""].filter(Boolean).join(" · ") }));
}

type Cli = { client_ref: string; nom: string; enseigne: string | null; segment: string | null; adresse: string | null; cp: string | null; ville: string | null;
  telephone: string | null; email: string | null; siret: string | null; site: string; source: string | null;
  commercial: string | null; poste: string | null; pannes: number | null; derniere_panne: string | null };
type Agg = { nu: number; du: number; retard_max: number; relances_max: number; fx_max: number; ca12: number; n_fact: number };
type Fact = { numero: string; nature: string; df: string; de: string | null; dr: string | null; ttc: number; nb_relances: number; echue: boolean; retard: number | null; delai: number | null };
type Dev = { devis_id: string; objet: string | null; ht: number; statut: string; dd: string | null; de: string | null; dr: string | null; redacteur: string | null; jours: number | null };
type Ctr = { contrat_id: string; formule: string; date_debut: string | null; date_fin: string | null; reconduction: string | null; prix: number | null; nb_equipements: number | null; statut: string; renouv: string | null };
type Plan = { planif_id: string; dp: string; creneau_prevu: string | null; type: string; priorite: string | null; statut: string; piece_attendue: string | null; notes_dispatch: string | null; tech: string | null };

const MAX_FACT = 150;

/** Everything the account sheet shows for one client, or null when the reference is unknown. */
export async function getFiche(ref: string): Promise<Fiche | null> {
  const [c] = await q<Cli>(`
    select c.client_ref, c.nom, c.enseigne, c.segment, c.adresse, c.cp, c.ville, c.telephone, c.email, c.siret, c.site, c.source,
      ${NOM("s")} as commercial, s.poste, cp.pannes_12m::int as pannes, cp.derniere_panne::text as derniere_panne
    from clients c left join client_commercial cc on cc.client_ref = c.client_ref left join salaries s on s.matricule = cc.commercial
      left join client_pannes cp on cp.client_ref = c.client_ref where c.client_ref = $1`, [ref]);
  if (!c) return null;

  const echue = `(date_reglement is null and date_echeance < $2::date)`;
  const [[agg], fact, rel, [ctr], [eq], devis, plan, appF, appD, notes, faits] = await Promise.all([
    q<Agg>(`select count(*) filter (where ${echue})::int as nu, coalesce(sum(${TTC}) filter (where ${echue}), 0)::float as du,
        coalesce(max($2::date - date_echeance) filter (where ${echue}), 0)::int as retard_max,
        coalesce(max(nb_relances) filter (where ${echue}), 0)::int as relances_max,
        coalesce(max(${TTC}) filter (where ${echue}), 0)::float as fx_max,
        coalesce(sum(montant_ht) filter (where date_facture >= $2::date - interval '12 months' and date_facture < $2::date), 0)::float as ca12,
        count(*)::int as n_fact
      from factures where client_ref = $1`, [ref, AUJOURDHUI]),
    q<Fact>(`select numero, nature, date_facture::text as df, date_echeance::text as de, date_reglement::text as dr, ${TTC}::float as ttc,
        coalesce(nb_relances, 0)::int as nb_relances, ${echue} as echue, ($2::date - date_echeance)::int as retard, (date_reglement - date_facture)::int as delai
      from factures where client_ref = $1 order by ${echue} desc, date_facture desc limit ${MAX_FACT}`, [ref, AUJOURDHUI]),
    q<{ id: number; ts: string; nb: number; ttc: number | null; canal: string | null; message: string | null }>(
      `select id, ${TS("created_at")} as ts, coalesce(array_length(factures, 1), 0)::int as nb, montant_ttc::float as ttc, canal, message from relances where client_ref = $1`, [ref]),
    q<Ctr>(`select contrat_id, formule, date_debut::text as date_debut, date_fin::text as date_fin, reconduction, prix_annuel_ht::float as prix, nb_equipements::int as nb_equipements,
        statut, dernier_renouvellement::text as renouv from contrats where client_ref = $1 order by date_fin desc nulls last limit 1`, [ref]),
    q<{ n: number; sous: number; types: string | null }>(`select count(*)::int as n, count(contrat_id)::int as sous, string_agg(distinct type, ', ') as types from equipements where client_ref = $1`, [ref]),
    q<Dev>(`select d.devis_id, d.objet, d.montant_ht::float as ht, d.statut, d.date_demande::text as dd, d.date_envoi::text as de, d.date_reponse::text as dr,
        ${NOM("s")} as redacteur, ($2::date - d.date_envoi)::int as jours
      from devis_hist d left join salaries s on s.matricule = d.redige_par where d.client_ref = $1 order by d.montant_ht desc`, [ref, AUJOURDHUI]),
    q<Plan>(`select p.planif_id, p.date_prevue::text as dp, p.creneau_prevu, p.type, p.priorite, p.statut, p.piece_attendue, p.notes_dispatch, ${NOM("s")} as tech
      from planif p left join salaries s on s.matricule = p.technicien where p.client_ref = $1 order by p.date_prevue`, [ref]),
    q<{ numero: string; ts: string; planif_id: string | null; ttc: number | null; tech: string | null }>(
      `select a.numero, ${TS("a.created_at")} as ts, a.planif_id, a.total_ttc::float as ttc, ${NOM("s")} as tech
       from app_factures a left join salaries s on s.matricule = a.technicien where a.client_ref = $1`, [ref]),
    q<{ devis_id: string; ts: string; objet: string | null; ht: number | null; tech: string | null }>(
      `select a.devis_id, ${TS("a.created_at")} as ts, a.objet, a.total_ht::float as ht, ${NOM("s")} as tech
       from app_devis a left join salaries s on s.matricule = a.technicien where a.client_ref = $1`, [ref]),
    actions(`fiche:note:${ref}:`),
    actions(`fiche:fait:${ref}`),
  ]);

  // Timeline
  const ev: Omit<Ev, "d">[] = [];
  for (const f of fact) {
    ev.push({ id: `fe:${f.numero}`, ts: f.df, k: "Facture", t: `Facture ${f.numero} émise`, s: `${NATURE[f.nature] ?? f.nature} · échéance le ${dateFr(f.de)}`, m: eur(f.ttc) });
    if (f.dr) ev.push({ id: `fr:${f.numero}`, ts: f.dr, k: "Règlement", t: `Facture ${f.numero} réglée`, s: `Émise le ${dateFr(f.df)}${f.delai != null ? ` · payée en ${int(f.delai)} j` : ""}`, m: eur(f.ttc) });
    else if (f.echue && f.de) ev.push({ id: `fx:${f.numero}`, ts: f.de, k: "Facture", t: `Facture ${f.numero} échue`, s: `${int(f.retard)} j de retard · ${pl(f.nb_relances, "relance")}`, m: eur(f.ttc) });
  }
  for (const r of rel) {
    const l1 = (r.message ?? "").split("\n").map((x) => x.trim()).find(Boolean) ?? "";
    ev.push({ id: `rl:${r.id}`, ts: r.ts, k: "Relance", t: `Relance validée dans Brévane OS · ${pl(r.nb, "facture")}`, s: [r.canal, l1.slice(0, 160)].filter(Boolean).join(" · "), m: eur(r.ttc) });
  }
  for (const d of devis) {
    const par = d.redacteur ? ` · rédigé par ${d.redacteur}` : "";
    const m = `${eur(d.ht)} HT`;
    if (d.de) ev.push({ id: `de:${d.devis_id}`, ts: d.de, k: "Devis", t: `Devis ${d.devis_id} envoyé`, s: `${d.objet ?? "Devis"}${par}${d.statut === "sans_reponse" ? " · resté sans réponse" : ""}`, m });
    else if (d.dd) ev.push({ id: `dd:${d.devis_id}`, ts: d.dd, k: "Devis", t: `Devis ${d.devis_id} demandé, pas encore envoyé`, s: `${d.objet ?? "Devis"}${par}`, m });
    if (d.dr && (d.statut === "accepte" || d.statut === "refuse"))
      ev.push({ id: `dr:${d.devis_id}`, ts: d.dr, k: "Devis", t: `Devis ${d.devis_id} ${d.statut === "accepte" ? "accepté" : "refusé"}`, s: d.objet ?? "Devis", m });
  }
  for (const p of plan)
    ev.push({ id: `pl:${p.planif_id}`, ts: p.dp, k: "Intervention", t: `${TYPE[p.type] ?? p.type} ${ETAT[p.statut] ?? p.statut} · ${p.planif_id}`,
      s: [p.priorite, p.creneau_prevu, p.tech, p.piece_attendue ? `pièce ${p.piece_attendue}` : "", p.notes_dispatch].filter(Boolean).join(" · "), m: "" });
  for (const a of appF)
    ev.push({ id: `af:${a.numero}`, ts: a.ts, k: "Terrain", t: `Facture ${a.numero} dictée sur le terrain`, s: ["Appli terrain", a.tech, a.planif_id].filter(Boolean).join(" · "), m: eur(a.ttc) });
  for (const a of appD)
    ev.push({ id: `ad:${a.devis_id}`, ts: a.ts, k: "Terrain", t: `Devis ${a.devis_id} dicté sur le terrain`, s: [a.objet, a.tech, "appli terrain"].filter(Boolean).join(" · "), m: `${eur(a.ht)} HT` });
  for (const [cle, n] of Object.entries(notes))
    if (n.note) ev.push({ id: cle, ts: n.created_at.replace(" ", "T").slice(0, 19), k: "Note", t: n.note, s: "Note ajoutée dans Brévane OS", m: "", cle });
  ev.sort((a, b) => (a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0));

  // Indicators
  const enAttente = devis.filter((d) => d.statut === "en_attente"), aEnvoyer = devis.filter((d) => d.statut === "a_envoyer");
  const enCours = [...enAttente, ...aEnvoyer];
  const dqTot = enCours.reduce((x, d) => x + d.ht, 0);
  const pannes = c.pannes ?? 0;
  const kpi = [
    { l: "Devis en cours", v: eur(dqTot), s: enAttente[0]?.jours != null ? `envoyé il y a ${int(enAttente[0].jours)} j` : aEnvoyer.length ? "à envoyer" : "aucun", c: "#18181B" },
    { l: "Échu TTC", v: eur(agg.du), s: pl(agg.nu, "facture"), c: agg.du > 0 ? "#A8401F" : "#18181B" },
    { l: "Facturé sur 12 mois", v: eur(agg.ca12), s: "HT", c: "#18181B" },
    { l: "Pannes sur 12 mois", v: int(pannes), s: c.derniere_panne ? `dernière le ${dateFr(c.derniere_panne)}` : "dépannages", c: "#18181B" },
  ];

  // Next step, deduced from the rows above
  const echu = ctr?.statut === "échu non renouvelé";
  const suivi = c.commercial ? ` Un appel de ${c.commercial} vaut mieux qu’un courriel.` : "";
  const prochain = plan.find((p) => p.dp >= AUJOURDHUI);
  let nx: Nx;
  if (agg.du > 0 && enAttente.length)
    nx = { t: `Appeler : un devis de ${eur(enAttente[0].ht)} et ${eur(agg.du)} d’impayés`, href: "/recouvrement", hl: "Voir la relance",
      s: `Le client attend une réponse sur « ${enAttente[0].objet ?? enAttente[0].devis_id} » et doit ${pl(agg.nu, "facture")}, dont une de ${eur(agg.fx_max)}. Proposez un échéancier avant de confirmer la commande.` };
  else if (agg.du > 0 && agg.relances_max >= 3)
    nx = { t: "Trancher : échéancier ou mise en demeure", href: "/recouvrement", hl: "Voir la relance",
      s: `${eur(agg.du)} échus sur ${pl(agg.nu, "facture")}, dont une de ${eur(agg.fx_max)}, la plus ancienne depuis ${int(agg.retard_max)} jours. ${pl(agg.relances_max, "relance")} sans effet${pannes > 0 ? `, mais le client a eu ${pl(pannes, "dépannage")} en 12 mois : l’échéancier garde la relation` : ""}.` };
  else if (agg.du > 0)
    nx = { t: `Relancer ${pl(agg.nu, "facture")} pour ${eur(agg.du)}`, href: "/recouvrement", hl: "Ouvrir les impayés",
      s: `La plus ancienne a ${int(agg.retard_max)} jours de retard, ${agg.relances_max ? `${pl(agg.relances_max, "relance")} au plus à ce jour` : "aucune relance à ce jour"}. La relance se rédige et se valide depuis les impayés.` };
  else if (aEnvoyer.length)
    nx = { t: `Envoyer le devis ${aEnvoyer[0].devis_id} de ${eur(aEnvoyer[0].ht)}`, href: "/suivi-devis", hl: "Voir le devis",
      s: `« ${aEnvoyer[0].objet ?? "Devis"} », demandé le ${dateFr(aEnvoyer[0].dd)}${aEnvoyer[0].redacteur ? `, rédigé par ${aEnvoyer[0].redacteur}` : ""}, n’est pas encore parti. Aucun impayé.` };
  else if (enAttente.length && echu && ctr)
    nx = { t: `Présenter le devis de ${eur(enAttente[0].ht)} et le contrat ensemble`, href: "/suivi-devis", hl: "Voir le devis",
      s: `Le contrat ${ctr.formule} a pris fin le ${dateFr(ctr.date_fin)} sans renouvellement${pannes > 0 ? ` et le client a eu ${pl(pannes, "panne")} en 12 mois` : ""}. Aucun impayé.` };
  else if (enAttente.length)
    nx = { t: `Rappeler au sujet du devis de ${eur(enAttente[0].ht)}`, href: "/suivi-devis", hl: "Voir le devis",
      s: `Le devis ${enAttente[0].devis_id} (« ${enAttente[0].objet ?? "Devis"} ») est parti le ${dateFr(enAttente[0].de)}, sans réponse depuis ${int(enAttente[0].jours)} jours.${suivi}` };
  else if (echu && ctr)
    nx = { t: `Proposer le renouvellement du contrat ${ctr.formule}`, href: "/clients", hl: "Voir les clients",
      s: `Échu le ${dateFr(ctr.date_fin)} et non renouvelé (reconduction ${ctr.reconduction ?? "non précisée"}) : ${eur(ctr.prix)} HT par an pour ${pl(ctr.nb_equipements ?? 0, "équipement")}.${pannes > 0 ? ` ${pl(pannes, "panne")} en 12 mois.` : ""}` };
  else if (prochain)
    nx = { t: `Intervention prévue le ${dateFr(prochain.dp)}`, href: "/terrain", hl: "Voir les interventions",
      s: `${TYPE[prochain.type] ?? prochain.type}${prochain.creneau_prevu ? `, créneau ${prochain.creneau_prevu}` : ""}${prochain.tech ? `, ${prochain.tech}` : ""}. Aucun impayé, aucun devis en attente.` };
  else
    nx = { t: "Rien n’attend sur ce compte", href: "/clients", hl: "Retour aux clients", s: "Aucune facture échue, aucun devis en attente, pas de contrat à renouveler." };

  const fx = fact.filter((f) => f.echue).sort((a, b) => b.ttc - a.ttc);
  const adresse = [c.adresse, [c.cp, c.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const fait = faits[`fiche:fait:${ref}`];
  return {
    ref: c.client_ref, nom: nice(c.nom), agence: c.site === "Vénissieux" ? "Lyon" : c.site === "Gennevilliers" ? "Paris" : c.site,
    segment: nice(c.segment) || "Segment non renseigné", ville: nice(c.ville), commercial: c.commercial,
    kpi, nx, fait: fait ? jour(fait.created_at) : null,
    ev: ev.map((e) => ({ ...e, d: jour(e.ts) })),
    evNote: agg.n_fact > MAX_FACT ? `Fil limité aux ${int(MAX_FACT)} factures les plus récentes ou échues, sur ${int(agg.n_fact)}.` : "",
    contact: [
      ["Enseigne", nice(c.enseigne), false], ["Téléphone", c.telephone ?? "Non renseigné", true], ["Courriel", c.email ?? "Non renseigné", false],
      ["Adresse", adresse || "Non renseignée", false], ["SIRET", c.siret ?? "Non renseigné", true], ["Source", [c.source, c.site].filter(Boolean).join(" · "), false],
      ["Suivi par", c.commercial ? `${c.commercial}${c.poste ? `, ${c.poste.toLowerCase()}` : ""}` : "Personne", false],
    ].filter((r) => r[1]) as [string, string, boolean][],
    contrat: ctr ? [
      ["Formule", `${ctr.formule} · ${ctr.contrat_id}`], ["Statut", ctr.statut], ["Période", `${dateFr(ctr.date_debut)} → ${dateFr(ctr.date_fin)}`],
      ["Reconduction", ctr.reconduction ?? "—"], ["Prix annuel", `${eur(ctr.prix)} HT`], ["Couvre", pl(ctr.nb_equipements ?? 0, "équipement")],
      ...(ctr.renouv ? [["Renouvelé le", dateFr(ctr.renouv)] as [string, string]] : []),
    ] : null,
    parc: eq.n ? `${pl(eq.n, "équipement")} au parc${eq.sous ? `, dont ${int(eq.sous)} sous contrat` : ""}${eq.types ? ` : ${eq.types.toLowerCase()}` : ""}.` : "Aucun équipement au parc.",
    dq: enCours.map((d) => ({ o: d.objet ?? "Devis", sub: `${d.devis_id} · ${d.de ? `envoyé le ${dateFr(d.de)}` : "à envoyer"}`, m: eur(d.ht) })),
    fx: fx.slice(0, 4).map((f) => ({ id: f.numero, sub: `${int(f.retard)} j de retard · ${pl(f.nb_relances, "relance")}`, m: eur(f.ttc) })),
    fxMore: !agg.nu ? "Aucune facture en retard." : agg.nu > 4 ? `et ${int(agg.nu - 4)} autre${agg.nu - 4 > 1 ? "s" : ""}` : "",
  };
}
