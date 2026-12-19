import { cache } from "react";
import { q } from "./db";
import { AUJOURDHUI } from "./fmt";
import { actions, type Action } from "./actions";

export type ScopeKey = "ALL" | "IDF" | "LYO";
type Site = "IDF" | "LYO";
const SITES: Site[] = ["IDF", "LYO"];
const SITE_DB: Record<Site, string> = { IDF: "Gennevilliers", LYO: "Vénissieux" };
const VILLE: Record<Site, string> = { IDF: "Paris", LYO: "Lyon" };
const LABEL: Record<ScopeKey, string> = { ALL: "Paris et Lyon", IDF: "Paris", LYO: "Lyon" };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const SEUIL_CHARGE = 3; // a technician with 3 visits or more on one day is counted as loaded

export type Dec = { cle: string; t: string; v: string; c: string; s: string; src: string; href?: string; hrefLabel?: string };
export type Val = { id: string; cle: string; kind: string; t: string; v: string; body: string; date: string; ville: string; charges: string[]; libres: string[] };
export type Routine = { id: string; cle: string; t: string; scope: string; how: string; why: string; src: string };
export type Jour = { date: string; jm: string; effectif: number; presents: number; absents: number; motifs: string; astreinte: number; visites: number; techsVisites: number; libres: number; surAbsent: number };
export type Depart = { date: string; ville: string; poste: string; suite: string | null };
export type EqScope = {
  label: string; salaries: number; salSub: string; techs: number; techSub: string; jour: Jour | null; departs: Depart[]; departsFrigo: number;
  nonRemplaces: number; depuis: string; niveaux: { niveau: string; n: number }[]; jours: Jour[]; dec: Dec[]; val: Val[]; rt: Routine[];
};
export type Equipes = { scopes: Record<ScopeKey, EqScope>; journal: Record<string, Action>; nSalaries: number; nPlanning: number; periode: string };

type Sal = { matricule: string; prenom: string; nom: string; initiales: string | null; poste: string; site: string; date_entree: string | null; date_sortie: string | null; niveau: string | null };
type Pl = { date: string; matricule: string; statut: string; astreinte: string | null };
type Vi = { d: string; technicien: string; agence: string; n: number };

const pl = (n: number, s: string, p = s + "s") => (n > 1 ? p : s);
const jm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const jma = (d: string) => `${jm(d)}/${d.slice(0, 4)}`;
const moisAn = (d: string) => `${MOIS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const weekend = (d: string) => [0, 6].includes(new Date(d + "T00:00:00Z").getUTCDay());
const MOTIF: Record<string, [string, string]> = { conge: ["congé", "congés"], formation: ["formation", "formations"], maladie: ["arrêt maladie", "arrêts maladie"] };
const court = (poste: string) => poste.replace(/^Technicien /, "").replace("cuisine professionnelle", "cuisine");

/** Headcount, presence and planned load for the three scopes, from the HR register, the HR planning and the dispatch plan. */
export async function loadEquipes(): Promise<Equipes> {
  const [sal, plan, vis, journal] = await Promise.all([
    q<Sal>(`select matricule, prenom, nom, initiales, poste, site, nullif(date_entree,'') as date_entree, nullif(date_sortie,'') as date_sortie,
      nullif(niveau_technique,'') as niveau from salaries`),
    q<Pl>(`select date, matricule, statut, nullif(astreinte,'') as astreinte from planning order by date`),
    q<Vi>(`select date_prevue::text as d, technicien, agence, count(*)::int as n from planif where technicien is not null group by 1, 2, 3`),
    actions("equipes:"),
  ]);
  const byMat = new Map(sal.map((s) => [s.matricule, s]));
  const actif = (s: Sal) => !s.date_sortie || s.date_sortie > AUJOURDHUI;
  const dates = [...new Set(plan.map((p) => p.date))].sort();
  const nomDe = (m: string) => { const s = byMat.get(m); return s ? `${s.prenom} ${s.nom}` : m; };

  // One day of presence against the planned visits, for a set of agencies.
  function jour(sites: Site[], date: string) {
    const dbs = sites.map((s) => SITE_DB[s]);
    const rows = plan.filter((p) => p.date === date && dbs.includes(byMat.get(p.matricule)?.site ?? ""));
    const v = vis.filter((x) => x.d === date && dbs.includes(x.agence));
    const nb = new Map<string, number>();
    for (const x of v) nb.set(x.technicien, (nb.get(x.technicien) ?? 0) + x.n);
    const st = new Map(rows.map((r) => [r.matricule, r]));
    const pres = rows.filter((r) => r.statut === "travail"), abs = rows.filter((r) => r.statut !== "travail");
    const motifs = Object.entries(abs.reduce<Record<string, number>>((a, r) => ({ ...a, [r.statut]: (a[r.statut] ?? 0) + 1 }), {}))
      .map(([k, n]) => `${n} ${MOTIF[k]?.[n > 1 ? 1 : 0] ?? k}`).join(", ");
    const libres = pres.filter((r) => !nb.has(r.matricule)).map((r) => r.matricule);
    const charges = [...nb.entries()].filter(([, n]) => n >= SEUIL_CHARGE).sort((a, b) => b[1] - a[1]);
    let surAbsent = 0, horsAstreinte = 0;
    for (const [m, n] of nb) { const r = st.get(m); if (r && r.statut !== "travail") surAbsent += n; if (!r || r.astreinte !== "oui") horsAstreinte += n; }
    const j: Jour = { date, jm: jm(date), effectif: rows.length, presents: pres.length, absents: abs.length, motifs, astreinte: rows.filter((r) => r.astreinte === "oui").length,
      visites: v.reduce((s, x) => s + x.n, 0), techsVisites: nb.size, libres: libres.length, surAbsent };
    return { j, libres, charges, horsAstreinte, maxV: Math.max(0, ...nb.values()) };
  }

  // A departure counts as replaced when a later hire joined the same agency on the same job (each hire fills one departure).
  function departs(site: Site): (Depart & { remplace: boolean; posteLong: string })[] {
    const tech = sal.filter((s) => s.niveau && s.site === SITE_DB[site]);
    const used = new Set<string>();
    return tech.filter((s) => s.date_sortie && s.date_sortie <= AUJOURDHUI).sort((a, b) => a.date_sortie!.localeCompare(b.date_sortie!)).map((d) => {
      const e = tech.filter((s) => s.poste === d.poste && s.date_entree && s.date_entree >= d.date_sortie! && !used.has(s.matricule))
        .sort((a, b) => a.date_entree!.localeCompare(b.date_entree!))[0];
      if (e) used.add(e.matricule);
      return { date: d.date_sortie!, ville: VILLE[site], poste: d.poste, posteLong: d.poste, suite: e ? jma(e.date_entree!) : null, remplace: !!e };
    });
  }

  function decisions(site: Site): Dec[] {
    const out: Dec[] = [], ville = VILLE[site], autre = VILLE[site === "IDF" ? "LYO" : "IDF"];
    const techs = sal.filter((s) => s.niveau && actif(s) && s.site === SITE_DB[site]);
    // Presence against load, day by day: visits given to an absent technician, then uncovered on-call days.
    for (const d of dates.filter((x) => x >= AUJOURDHUI)) {
      const { j, horsAstreinte } = jour([site], d);
      if (j.surAbsent > 0) out.push({ cle: `equipes:dec:absent:${d}:${site}`, c: "#A8401F", src: "planning · planif", href: "/terrain", hrefLabel: "Ouvrir Interventions",
        t: `${ville} : ${j.surAbsent} ${pl(j.surAbsent, "visite planifiée", "visites planifiées")} pour des absents le ${j.jm}`, v: `${j.absents} ${pl(j.absents, "absent")}`,
        s: `${j.absents} ${pl(j.absents, "technicien absent", "techniciens absents")} ce jour-là (${j.motifs}) pour ${j.visites} visites planifiées. ${j.libres} ${pl(j.libres, "technicien présent n’a", "techniciens présents n’ont")} aucune visite : à qui réaffecter ?` });
      if (weekend(d) && j.astreinte === 0) out.push({ cle: `equipes:dec:astreinte:${d}:${site}`, c: "#A8401F", src: "planning", t: `${ville} : aucune astreinte le ${j.jm}`, v: "0",
        s: `Aucun technicien de ${SITE_DB[site]} n’est d’astreinte ce jour-là, pour ${j.visites} ${pl(j.visites, "visite planifiée", "visites planifiées")}. Qui prend l’astreinte ?` });
      else if (weekend(d) && horsAstreinte > 0) out.push({ cle: `equipes:dec:astreinte:${d}:${site}`, c: "#A8401F", src: "planning · planif", href: "/terrain", hrefLabel: "Ouvrir Interventions",
        t: `${ville} : ${horsAstreinte} ${pl(horsAstreinte, "visite")} hors astreinte le ${j.jm}`, v: `${j.astreinte} d’astreinte`,
        s: `${horsAstreinte} ${pl(horsAstreinte, "visite est affectée", "visites sont affectées")} à des techniciens qui ne sont pas d’astreinte ce jour-là. Les confier aux ${j.astreinte} techniciens d’astreinte, ou les décaler ?` });
    }
    const dep = departs(site), non = dep.filter((d) => !d.remplace);
    if (non.length) {
      const parPoste = Object.entries(non.reduce<Record<string, number>>((a, d) => ({ ...a, [d.posteLong]: (a[d.posteLong] ?? 0) + 1 }), {}))
        .map(([p, n]) => `${n} ${/frigoriste/.test(p) ? pl(n, "frigoriste") : `${pl(n, "technicien")} ${court(p)}`}`).join(", ");
      const juniors = techs.filter((s) => s.niveau === "junior").length;
      out.push({ cle: `equipes:dec:depart:${site}`, c: "#A8401F", src: "salaries",
        t: `${ville} : ${non.length} ${pl(non.length, "départ")} de ${pl(non.length, "technicien")} sans entrée au même poste depuis`, v: `${non.length} ${pl(non.length, "poste")}`,
        s: `${dep.length} ${pl(dep.length, "départ")} à ${SITE_DB[site]} entre le ${jma(dep[0].date)} et le ${jma(dep[dep.length - 1].date)}, dont ${dep.filter((d) => /frigoriste/.test(d.poste)).length} frigoristes. ${dep.length - non.length} ${pl(dep.length - non.length, "a été suivi", "ont été suivis")} d’une entrée au même poste ; restent : ${parPoste}. La procédure de sauvegarde exclut embauche et licenciement : faire monter en compétence une partie des ${juniors} juniors de l’agence, ou rééquilibrer la charge avec ${autre} ?` });
    }
    if (dates.includes(AUJOURDHUI)) {
      const { j, maxV } = jour([site], AUJOURDHUI);
      if (j.libres > 0) out.push({ cle: `equipes:dec:libres:${AUJOURDHUI}:${site}`, c: "#C86F36", src: "planning · planif", href: "/terrain", hrefLabel: "Ouvrir Interventions",
        t: `${ville} : ${j.libres} ${pl(j.libres, "technicien présent", "techniciens présents")} sans visite le ${j.jm}`, v: `${j.libres} / ${j.presents}`,
        s: `Le même jour, ${j.visites} visites sont réparties sur ${j.techsVisites} techniciens, jusqu’à ${maxV} pour un seul. ${j.absents} ${pl(j.absents, "absent")}${j.motifs ? ` (${j.motifs})` : ""}, ${j.surAbsent ? `${j.surAbsent} visites affectées à un absent` : "aucune visite affectée à un absent"}. Problème de planning ou d’effectif : à vous de le dire.` });
    }
    const groupes = Object.entries(techs.reduce<Record<string, Sal[]>>((a, s) => (s.initiales ? { ...a, [s.initiales]: [...(a[s.initiales] ?? []), s] } : a), {})).filter(([, g]) => g.length > 1);
    if (groupes.length) out.push({ cle: `equipes:dec:ini:${site}`, c: "#C86F36", src: "salaries",
      t: `${ville} : ${groupes.length} ${pl(groupes.length, "paire")} d’initiales identiques`, v: `${groupes.reduce((s, [, g]) => s + g.length, 0)} techniciens`,
      s: `${groupes.map(([i, g]) => `${i} : ${g.map((s) => `${s.prenom} ${s.nom}`).join(" et ")}.`).join(" ")} Un bon ou un rapport signé par initiales ne dit pas lequel des deux a fait la visite. Attribuer un code distinct à chacun ?` });
    return out;
  }

  // The day where the most technicians carry 3 visits or more while colleagues of the same agency have none.
  function aValider(site: Site): Val[] {
    const best = dates.filter((d) => d >= AUJOURDHUI).map((d) => ({ d, ...jour([site], d) })).filter((x) => x.charges.length && x.libres.length)
      .sort((a, b) => b.charges.length - a.charges.length || a.d.localeCompare(b.d))[0];
    if (!best) return [];
    const desc = (m: string) => { const s = byMat.get(m); return `${nomDe(m)}${s ? ` (${court(s.poste)}, ${s.niveau})` : ""}`; };
    const charges = best.charges.map(([m, n]) => `${desc(m)} : ${n} visites`), libres = best.libres.map(desc);
    const id = `reeq:${best.d}:${site}`;
    return [{ id, cle: `equipes:val:${id}`, kind: "Note au dispatch", t: `Rééquilibrer le ${jm(best.d)} à ${VILLE[site]}`, date: jma(best.d), ville: VILLE[site], charges, libres,
      v: `${charges.length} ${pl(charges.length, "technicien")} à ${SEUIL_CHARGE} visites ou plus`,
      body: `Chargés : ${charges.join(" ; ")}.\nPrésents sans visite (${libres.length}) : ${libres.slice(0, 6).join(", ")}${libres.length > 6 ? ` et ${libres.length - 6} autres` : ""}.` }];
  }

  function scope(key: ScopeKey): EqScope {
    const sites = key === "ALL" ? SITES : [key], dbs = sites.map((s) => SITE_DB[s]);
    const act = sal.filter((s) => actif(s) && dbs.includes(s.site)), techs = act.filter((s) => s.niveau);
    const nSite = (l: Sal[], s: Site) => l.filter((x) => x.site === SITE_DB[s]).length;
    const jours = dates.map((d) => jour(sites, d)), auj = jours.find((x) => x.j.date === AUJOURDHUI) ?? jours[0];
    const dep = sites.flatMap(departs).sort((a, b) => b.date.localeCompare(a.date));
    const niveaux = ["junior", "confirmé", "senior"].map((n) => ({ niveau: n, n: techs.filter((s) => s.niveau === n).length }));
    const autres = techs.filter((s) => !["junior", "confirmé", "senior"].includes(s.niveau!)).length;
    if (autres) niveaux.push({ niveau: "autre", n: autres });
    const we = jours.filter((x) => x.j.effectif > 0 && (weekend(x.j.date) || x.j.astreinte === x.j.effectif)).pop();
    const absSemaine = jours.reduce((s, x) => s + x.j.absents, 0), surAbs = jours.reduce((s, x) => s + x.j.surAbsent, 0);
    const parSite = (f: (s: Site) => number) => (key === "ALL" ? ` (${SITES.map((s) => `${f(s)} ${VILLE[s]}`).join(", ")})` : "");
    const rt: Routine[] = [];
    if (auj) rt.push({ id: "libres", cle: "equipes:rt:libres", t: "Signaler les techniciens sans visite", src: "planning · planif",
      scope: `${auj.j.libres} le ${auj.j.jm}${parSite((s) => jour([s], auj.j.date).j.libres)}`,
      how: "Chaque soir, lister les techniciens présents le lendemain sans visite planifiée et les proposer à la planification.",
      why: `Le ${auj.j.jm}, ${auj.j.libres} techniciens présents n’avaient aucune visite planifiée, ${auj.charges.length ? `pendant que ${auj.charges.length} en avaient ${SEUIL_CHARGE} ou plus` : `et aucun n’en avait ${SEUIL_CHARGE} ou plus`}.` },
      { id: "conges", cle: "equipes:rt:conges", t: "Tenir compte des congés et formations", src: "planning · planif",
        scope: `${auj.j.absents} ${pl(auj.j.absents, "absence")} le ${auj.j.jm}${auj.j.motifs ? ` · ${auj.j.motifs}` : ""}`,
        how: "Retirer des tournées les techniciens absents et prévenir la planification avant qu’une visite leur soit attribuée.",
        why: `Du ${jm(dates[0])} au ${jm(dates[dates.length - 1])}, ${absSemaine} journées d’absence sont saisies au planning RH, pas dans l’outil d’intervention. ${surAbs ? `${surAbs} visites sont affectées à un absent.` : "Aucune visite n’est affectée à un absent cette semaine."}` });
    if (we) rt.push({ id: "astreinte", cle: "equipes:rt:astreinte", t: "Vérifier la couverture d’astreinte", src: "planning · planif",
      scope: `${we.j.astreinte} d’astreinte le ${we.j.jm}${parSite((s) => jour([s], we.j.date).j.astreinte)} · ${we.j.visites} visites`,
      how: "Avant chaque week-end, comparer les visites planifiées aux techniciens d’astreinte et signaler celles qui n’ont personne en face.",
      why: `Le ${we.j.jm}, ${we.j.visites} visites sont planifiées pour ${we.j.astreinte} techniciens d’astreinte ; ${we.horsAstreinte ? `${we.horsAstreinte} sont affectées hors astreinte.` : "toutes sont affectées à un technicien d’astreinte."}` });
    return {
      label: LABEL[key], salaries: act.length, salSub: key === "ALL" ? SITES.map((s) => `${nSite(act, s)} ${VILLE[s]}`).join(" · ") : SITE_DB[key],
      techs: techs.length, techSub: key === "ALL" ? SITES.map((s) => `${nSite(techs, s)} ${VILLE[s]}`).join(" · ") : `${niveaux[0].n} juniors`,
      jour: auj?.j ?? null, departs: dep.map(({ date, ville, poste, suite }) => ({ date: jma(date), ville, poste, suite })),
      departsFrigo: dep.filter((d) => /frigoriste/.test(d.poste)).length, nonRemplaces: dep.filter((d) => !d.remplace).length,
      depuis: dep.length ? moisAn(dep[dep.length - 1].date) : "", niveaux, jours: jours.map((x) => x.j),
      dec: sites.flatMap(decisions), val: sites.flatMap(aValider), rt,
    };
  }

  return { scopes: { ALL: scope("ALL"), IDF: scope("IDF"), LYO: scope("LYO") }, journal, nSalaries: sal.filter(actif).length,
    nPlanning: new Set(plan.map((p) => p.matricule)).size, periode: dates.length ? `du ${jm(dates[0])} au ${jm(dates[dates.length - 1])}` : "" };
}

export const getEquipes = cache(loadEquipes);
