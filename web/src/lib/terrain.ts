import { q } from "./db";
import { actions, type Action } from "./actions";
import { AUJOURDHUI, eur, int } from "./fmt";
import { COUT_REVISITE, H_REVISITE } from "./kit";

export type ScopeKey = "ALL" | "IDF" | "LYO";
export type Visite = { id: string; d: string; creneau: string; agence: string; client_ref: string; client: string; type: string; type_label: string;
  priorite: string | null; mat: string; tech: string; statut: string; statut_label: string; piece: string | null; piece_lib: string | null;
  stock: number | null; piece_recue: boolean };
type Present = { date: string; matricule: string; nom: string; site: string; poste: string; niveau: string | null };
type Kit = { site: string; manques: number; techs: number; sous: number; lignes: number };
type AppStat = { kind: "f" | "d"; site: string | null; n: number; ht: number };

export type Decision = { id: string; t: string; v: string; c: string; s: string; src: string };
export type Validation = { id: string; kind: string; t: string; client_ref: string; v: string; body: string; note: string; journal: string };
export type Routine = { id: string; t: string; scope: string; how: string; why: string; src: string; live?: boolean };
export type Kpi = [string, string, string, string];
export type Doc = { id: string; quand: string; technicien: string; client_nom: string | null; site: string | null; total_ht: number; transcript: string | null;
  objet: string | null; payload: { regle?: string; lignes?: { libelle: string; quantite: number; total_ht: number }[] } | null };
export type Scope = { label: string; site: string | null; dec: Decision[]; val: Validation[]; rt: Routine[]; kpi: Kpi[]; jour: Visite[]; creneaux: string[];
  retours: [string, string][]; app: { nf: number; hf: number; nd: number; hd: number } };
export type Terrain = { jour: string; semaine: string; nVisites: number; nTechs: number; dernier: string | null; scopes: Record<ScopeKey, Scope>;
  fs: Doc[]; ds: Doc[]; journal: Record<string, Action> };

const SITE: Record<ScopeKey, [string, string | null]> = { ALL: ["Paris et Lyon", null], IDF: ["Paris", "Gennevilliers"], LYO: ["Lyon", "Vénissieux"] };
const TYPE: Record<string, string> = { depannage: "Dépannage", revisite: "Retour", preventive: "Préventive", controle_etancheite: "Contrôle d’étanchéité",
  installation: "Installation", visite_devis: "Visite avant devis" };
const STATUT: Record<string, string> = { planifiee: "Planifiée", en_cours: "En cours", en_attente_piece: "Attente pièce" };
const PRIO = (p: string | null) => (p === "P1" ? 1 : p === "P2" ? 2 : 3);
const NIV = (n: string | null) => (n === "senior" ? 0 : n === "confirmé" ? 1 : n === "junior" ? 2 : 3);
const jm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const cr = (c: string) => c.replace("-", " à ");
const heures = (c: string) => { const [a, b] = c.split("-").map((h) => { const [H, M] = h.split(":").map(Number); return M ? `${H} h ${M}` : `${H} h`; }); return `entre ${a} et ${b}`; };
const jourLong = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }).replace(/^1 /, "1er ");
const pl = (n: number, s: string, p = s + "s") => `${int(n)} ${n > 1 ? p : s}`;
const dec1 = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

function build(key: ScopeKey, Vall: Visite[], Pall: Present[], Kall: Kit[], stats: AppStat[], semaine: string): Scope {
  const [label, site] = SITE[key];
  const V = site ? Vall.filter((v) => v.agence === site) : Vall;
  const P = site ? Pall.filter((p) => p.site === site) : Pall;
  const K = Kall.filter((k) => !site || k.site === site).reduce((a, k) => ({ manques: a.manques + k.manques, techs: a.techs + k.techs, sous: a.sous + k.sous, lignes: a.lignes + k.lignes }),
    { manques: 0, techs: 0, sous: 0, lignes: 0 });
  const occupe = new Set(Vall.map((v) => `${v.mat}|${v.d}`));
  const libres = (d: string, agence?: string) => P.filter((p) => p.date === d && (!agence || p.site === agence) && !occupe.has(`${p.matricule}|${d}`))
    .sort((a, b) => NIV(a.niveau) - NIV(b.niveau) || a.nom.localeCompare(b.nom));
  const qui = (p: Present) => `${p.nom} (${p.poste.toLowerCase()}${p.niveau ? ` ${p.niveau}` : ""})`;

  const grp = new Map<string, Visite[]>(), tj = new Map<string, Visite[]>();
  for (const v of V) {
    const a = `${v.mat}|${v.d}|${v.creneau}`, b = `${v.mat}|${v.d}`;
    grp.set(a, [...(grp.get(a) ?? []), v]); tj.set(b, [...(tj.get(b) ?? []), v]);
  }
  const nP1 = (g: Visite[]) => g.filter((v) => v.priorite === "P1").length;
  const conflits = [...grp.values()].filter((g) => g.length > 1);
  const confP1 = conflits.filter((g) => nP1(g) > 0);
  const att = V.filter((v) => v.statut === "en_attente_piece"), zero = att.filter((v) => v.stock === 0);
  const retours = V.filter((v) => v.type === "revisite");
  const jour = V.filter((v) => v.d === AUJOURDHUI);
  const libresJour = libres(AUJOURDHUI), presentsJour = P.filter((p) => p.date === AUJOURDHUI).length;

  // --- À décider -------------------------------------------------------------------------------------------------
  const dec: Decision[] = [];
  if (conflits.length) {
    const w = [...conflits].sort((a, b) => b.length - a.length || nP1(b) - nP1(a) || a[0].d.localeCompare(b[0].d) || a[0].creneau.localeCompare(b[0].creneau))[0];
    const lib = libres(w[0].d, w[0].agence);
    dec.push({ id: "conf", c: confP1.length ? "#A8401F" : "#C86F36", v: int(conflits.length), src: "planif · planning · salaries",
      t: `${pl(conflits.length, "créneau réservé", "créneaux réservés")} deux fois${confP1.length ? `, dont ${int(confP1.length)} avec une urgence P1` : ""}`,
      s: `Le ${jm(w[0].d)} de ${cr(w[0].creneau)}, ${w[0].tech} a ${w.length} visites${nP1(w) ? `, dont ${nP1(w)} P1` : ""}. Ce jour-là, ${pl(lib.length, "technicien présent", "techniciens présents")} à ${w[0].agence} ${lib.length > 1 ? "n’ont" : "n’a"} aucune visite planifiée${lib[0] ? `, dont ${qui(lib[0])}` : ""}. Je propose les réaffectations ; vous choisissez.` });
  }
  if (att.length) {
    const tri = [...att].sort((a, b) => PRIO(a.priorite) - PRIO(b.priorite) || (a.stock ?? 1) - (b.stock ?? 1) || a.d.localeCompare(b.d));
    const ex = site ? tri.slice(0, 2) : [tri.find((v) => v.agence === "Gennevilliers"), tri.find((v) => v.agence === "Vénissieux")].filter((v): v is Visite => !!v);
    const parAgence = site ? "" : `${int(att.filter((v) => v.agence === "Gennevilliers").length)} à Paris, ${int(att.filter((v) => v.agence === "Vénissieux").length)} à Lyon. `;
    dec.push({ id: "wait", c: "#C86F36", v: int(att.length), src: "planif · stock_magasins · catalogue",
      t: `${pl(att.length, "retour bloqué", "retours bloqués")} en attente de pièce`,
      s: `${parAgence}Prévus à partir du ${jm(att.map((v) => v.d).sort()[0])}. Pour ${int(zero.length)} d’entre eux, le magasin de l’agence n’a plus la pièce en stock. ${ex.map((v) => `${v.client} (${v.priorite ?? "sans priorité"}) attend ${v.piece}`).join(" ; ")}. Confirmer les dates ou prévenir les clients du décalage : à vous de dire.` });
  }
  const maxJour = Math.max(0, ...[...tj.values()].map((g) => g.length));
  const pleins = [...tj.values()].filter((g) => g.length === maxJour && maxJour >= 4);
  if (pleins.length) {
    const d = pleins.map((g) => g[0].d).sort()[0], ceJour = pleins.filter((g) => g[0].d === d), lib = libres(d);
    dec.push({ id: "charge", c: "#C86F36", v: int(ceJour.length), src: "planif · planning",
      t: `${pl(ceJour.length, "technicien a", "techniciens ont")} ${maxJour} visites le ${jm(d)}, ${pl(lib.length, "présent n’en a", "présents n’en ont")} aucune`,
      s: `${ceJour.map((g) => g[0].tech).join(", ")} ${ceJour.length > 1 ? "enchaînent chacun" : "enchaîne"} ${maxJour} visites le ${jm(d)}, sur les quatre créneaux de la journée. Le même jour, ${pl(lib.length, "technicien présent", "techniciens présents")} au planning ${lib.length > 1 ? "n’ont" : "n’a"} aucune visite. Rééquilibrer la journée ou la laisser telle quelle : à vous de décider.` });
  } else if (libresJour.length) {
    dec.push({ id: "vide", c: "#C86F36", v: int(libresJour.length), src: "planning · planif",
      t: `${pl(libresJour.length, "technicien présent", "techniciens présents")} sans visite dans le planning`,
      s: `Le ${jm(AUJOURDHUI)}, ${pl(presentsJour, "technicien travaille", "techniciens travaillent")} (${label}) mais ${int(libresJour.length)} ${libresJour.length > 1 ? "n’ont" : "n’a"} aucune visite enregistrée${key === "LYO" ? " : à Lyon, les bons d’intervention sont encore sur papier" : ""}. Faire saisir les visites dans l’outil, ou laisser tel quel ?` });
  }

  // --- À valider : réaffectations des créneaux en double du jour, puis messages aux clients des retours P1 ---------------
  const val: Validation[] = [], pool = new Map<string, Present[]>(), deplace = new Set<string>();
  for (const g of conflits.filter((x) => x[0].d === AUJOURDHUI)) {
    const ordre = [...g].sort((a, b) => (a.statut === "en_cours" ? 0 : 1) - (b.statut === "en_cours" ? 0 : 1) || PRIO(a.priorite) - PRIO(b.priorite));
    for (const v of ordre.slice(1)) {
      if (v.statut === "en_cours") continue; // the technician is already on site
      if (!pool.has(v.agence)) pool.set(v.agence, libres(AUJOURDHUI, v.agence));
      const L = pool.get(v.agence)!.shift();
      if (!L) continue;
      deplace.add(v.id);
      val.push({ id: `reaf:${v.id}`, kind: "Réaffectation", t: v.client, client_ref: v.client_ref, v: `${jm(v.d)} · ${v.creneau.replace("-", "–")}`,
        body: `${v.type_label}${v.priorite ? ` ${v.priorite}` : ""} : passer de ${v.tech} à ${L.nom}.\n${v.tech} a ${g.length} visites sur ce créneau. ${qui(L)} est présent le ${jm(v.d)} et n’a aucune visite planifiée.`,
        note: "Valider inscrit la réaffectation au journal ; le planning exporté n’est pas modifié.", journal: `${v.id} : ${v.mat} → ${L.matricule}` });
    }
  }
  const c0 = jour[0]?.creneau;
  for (const v of jour) {
    if (v.type !== "revisite" || v.statut !== "planifiee" || v.priorite !== "P1" || v.creneau !== c0 || deplace.has(v.id)) continue;
    const body = `Bonjour, ${v.piece_recue ? `la pièce attendue (${(v.piece_lib ?? v.piece ?? "").trim()}) est arrivée.` : ""}${v.tech} passera le ${jourLong(v.d)} ${heures(v.creneau)} pour ${v.piece_recue ? "terminer la réparation" : "la suite de l’intervention"}.\nLe SAV Brévane`;
    val.push({ id: `sms:${v.id}`, kind: "Message client", t: v.client, client_ref: v.client_ref, v: `${jm(v.d)} · ${v.creneau.replace("-", "–")}`, body,
      note: "Aucun SMS n’est réellement envoyé (contacts fictifs) : valider inscrit le message au journal.", journal: body });
  }

  // --- Confié aux agents ------------------------------------------------------------------------------------------
  const app = { nf: 0, hf: 0, nd: 0, hd: 0 };
  for (const s of stats) if (!site || s.site === site) { if (s.kind === "f") { app.nf += s.n; app.hf += s.ht; } else { app.nd += s.n; app.hd += s.ht; } }
  const retJour = jour.filter((v) => v.type === "revisite" && v.piece_recue).length;
  const rt: Routine[] = [
    { id: "eta", t: "Prévenir le client de son créneau", scope: `${pl(jour.length, "visite")} le ${jm(AUJOURDHUI)}`,
      how: "Préparer la veille un SMS avec le nom du technicien et la plage horaire, puis un message s’il prend du retard.",
      why: `${pl(jour.length, "visite est prévue", "visites sont prévues")} le ${jm(AUJOURDHUI)} (${label}), dont ${pl(retJour, "retour")} avec la pièce reçue. Aujourd’hui, aucun message ne part vers le client avant le passage du technicien.`,
      src: "planif · salaries · clients" },
    { id: "piece", t: "Replanifier dès que la pièce arrive", scope: `${pl(att.length, "retour")} en attente`,
      how: "Suivre les pièces attendues et proposer un créneau de retour dès que le magasin de l’agence les a en stock.",
      why: `${pl(att.length, "retour attend", "retours attendent")} une pièce, dont ${int(zero.length)} que le magasin de l’agence n’a plus en stock.`,
      src: "planif · stock_magasins · catalogue" },
    { id: "double", t: "Signaler les créneaux réservés deux fois", scope: conflits.length ? `${pl(conflits.length, "conflit")} cette semaine` : "aucun conflit cette semaine",
      how: "Contrôler chaque soir le planning du lendemain et proposer un technicien présent et libre pour chaque conflit.",
      why: `${pl(conflits.length, "créneau porte", "créneaux portent")} plusieurs visites pour le même technicien ${semaine}, dont ${int(confP1.length)} avec une urgence P1.`,
      src: "planif · planning" },
    { id: "fac", live: true, t: "Facturer le jour de l’intervention", scope: `${pl(app.nf, "facture")} · ${int(app.nd)} devis dictés · ${eur(app.hf + app.hd)} HT`,
      how: "Le technicien dicte son compte rendu dans l’appli. Voxtral transcrit, Mistral Medium extrait les pièces et la durée ; les prix viennent de la grille 2026 et du contrat du client, jamais de l’IA.",
      why: "La facture ou le devis est prêt avant que le technicien quitte le client, au lieu d’attendre la ressaisie du bon d’intervention.",
      src: "planif · contrats · catalogue · app_factures · app_devis" },
  ];

  const kpi: Kpi[] = [
    [`Visites ${semaine}`, int(V.length), site ? `${int(V.filter((v) => v.statut === "planifiee").length)} planifiées · ${int(V.filter((v) => v.statut === "en_cours").length)} en cours`
      : `${int(V.filter((v) => v.agence === "Gennevilliers").length)} Paris · ${int(V.filter((v) => v.agence === "Vénissieux").length)} Lyon`, "#18181B"],
    ["En attente de pièce", int(att.length), `${int(zero.length)} sans stock au magasin`, "#A35A14"],
    ["Créneaux en double", int(conflits.length), confP1.length ? `${int(confP1.length)} avec une urgence P1` : "aucune urgence P1", confP1.length ? "#A8401F" : "#18181B"],
    ["Visites par technicien-jour", tj.size ? dec1(V.length / tj.size) : "—", `${int(tj.size)} journées de technicien avec visite`, "#18181B"],
  ];
  const lignes: [string, string][] = [
    [`Retours planifiés ${semaine}`, int(retours.length)],
    ["dont retours en attente d’une pièce", int(att.length)],
    ["dont pièce à zéro au magasin de l’agence", int(zero.length)],
    [`Pièces manquées au camion sur 12 mois (${pl(K.techs, "technicien")})`, int(K.manques)],
    ["Lignes de kit sous la quantité cible dans les camions", `${int(K.sous)} / ${int(K.lignes)}`],
    [`Coût d’un retour, hypothèse du kit camion (${H_REVISITE.toLocaleString("fr-FR")} h de technicien + véhicule)`, eur(COUT_REVISITE)],
    ["Coût estimé des retours pour pièce manquante, sur 12 mois", `≈ ${eur(K.manques * COUT_REVISITE)}`],
    [`Coût estimé des retours planifiés ${semaine}`, `≈ ${eur(retours.length * COUT_REVISITE)}`],
  ];
  return { label, site, dec, val, rt, kpi, jour, creneaux: [...new Set(jour.map((v) => v.creneau))].sort(), retours: lignes, app };
}

const FEED = (table: string, id: string, objet: string) => `
  select x.${id} as id, to_char(x.created_at at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI:SS') as quand,
    coalesce(s.prenom || ' ' || s.nom, x.technicien) as technicien, c.nom as client_nom, c.site, x.total_ht::float, x.transcript, ${objet} as objet, x.payload
  from ${table} x left join clients c using (client_ref) left join salaries s on s.matricule = x.technicien order by x.created_at desc limit 30`;

export async function getTerrain(): Promise<Terrain> {
  const [rows, P, K, fs, ds, stats, [last], journal] = await Promise.all([
    q<Omit<Visite, "type_label" | "statut_label">>(`
      select p.planif_id as id, p.date_prevue::text as d, p.creneau_prevu as creneau, p.agence, p.client_ref, coalesce(c.nom, p.client_nom) as client,
        p.type, p.priorite, p.technicien as mat, coalesce(s.prenom || ' ' || s.nom, p.technicien) as tech, p.statut, p.piece_attendue as piece,
        cat.libelle as piece_lib, (case when p.agence = 'Gennevilliers' then m.stock_gennevilliers else m.stock_venissieux end)::int as stock,
        coalesce(p.notes_dispatch ilike '%reçue%', false) as piece_recue
      from planif p left join clients c on c.client_ref = p.client_ref left join salaries s on s.matricule = p.technicien
        left join catalogue cat on cat.ref = p.piece_attendue left join stock_magasins m on m.ref = p.piece_attendue
      order by p.date_prevue, p.creneau_prevu, case p.priorite when 'P1' then 1 when 'P2' then 2 else 3 end, p.planif_id`),
    q<Present>(`select pl.date, pl.matricule, s.prenom || ' ' || s.nom as nom, s.site, s.poste, s.niveau_technique as niveau
      from planning pl join salaries s on s.matricule = pl.matricule where pl.statut = 'travail'`),
    q<Kit>(`select k.site, k.manques::int, k.techs::int, coalesce(v.sous, 0)::int as sous, coalesce(v.lignes, 0)::int as lignes
      from (select site, sum(manques_12m) as manques, count(distinct matricule) as techs from kit_tech group by 1) k
      left join (select s.site, count(*) filter (where v.quantite < v.quantite_cible_kit) as sous, count(*) as lignes
        from stock_vehicules v join salaries s on s.matricule = v.technicien group by 1) v using (site)`),
    q<Doc>(FEED("app_factures", "numero", "null::text")),
    q<Doc>(FEED("app_devis", "devis_id", "x.objet")),
    q<AppStat>(`select 'f' as kind, c.site, count(*)::int as n, coalesce(sum(f.total_ht), 0)::float as ht from app_factures f left join clients c using (client_ref) group by 2
      union all select 'd', c.site, count(*)::int, coalesce(sum(d.total_ht), 0)::float from app_devis d left join clients c using (client_ref) group by 2`),
    q<{ dernier: string | null }>(`select to_char(max(created_at) at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI') as dernier
      from (select created_at from app_factures union all select created_at from app_devis) u`),
    actions("terrain:"),
  ]);
  const V: Visite[] = rows.map((r) => ({ ...r, type_label: TYPE[r.type] ?? r.type, statut_label: STATUT[r.statut] ?? r.statut }));
  const dates = [...new Set(V.map((v) => v.d))].sort();
  const semaine = dates.length ? `du ${dates[0].slice(8, 10)} au ${jm(dates[dates.length - 1])}` : "de la semaine";
  const scope = (k: ScopeKey) => build(k, V, P, K, stats, semaine);
  return { jour: AUJOURDHUI, semaine, nVisites: V.length, nTechs: new Set(V.map((v) => v.mat)).size, dernier: last?.dernier ?? null,
    scopes: { ALL: scope("ALL"), IDF: scope("IDF"), LYO: scope("LYO") }, fs, ds, journal };
}
