import { q } from "./db";
import { actions, type Action } from "./actions";
import { AUJOURDHUI } from "./fmt";

export type Cat = "panne" | "devis" | "relance_piece" | "reclamation" | "facture" | "relance_heure" | "parti" | "devis_menace" | "fournisseur" | "autre";

/** Sorting rules, applied in this order to every incoming e-mail (first match wins). `regle` is shown to the user as-is. */
export const CATS: Record<Cat, { label: string; pour: string; regle: string }> = {
  fournisseur: { label: "Réponse d’un fournisseur (garantie)", pour: "Achats", regle: "boîte achats@ ou expéditeur fournisseur" },
  parti: { label: "Client parti chez un autre dépanneur", pour: "Vous", regle: "corps : « autre dépanneur », « ne plus envoyer personne »" },
  devis_menace: { label: "Relance de devis avec menace de départ", pour: "Vous", regle: "corps : « concurrent », « autre devis »" },
  facture: { label: "Facture contestée", pour: "Octave", regle: "objet ou corps : « facture »" },
  reclamation: { label: "Réclamation sur le délai ou le contrat", pour: "Vous", regle: "corps : « inadmissible », « plus sous contrat », « réclamation »" },
  relance_piece: { label: "Relance : pièce ou retour du technicien", pour: "Gaspard", regle: "corps : « pièce »" },
  relance_heure: { label: "Relance : heure de passage", pour: "Gaspard", regle: "objet ou corps : « toujours personne », « relance », « rappeler », « sans nouvelles »" },
  devis: { label: "Demande de devis", pour: "Lise", regle: "boîte devis@, ou « devis », « chiffrage »" },
  panne: { label: "Nouvelle panne ou demande d’intervention", pour: "Elie accuse réception, Gaspard planifie", regle: "tout autre message reçu sur sav@ ou sav-lyon@" },
  autre: { label: "Autre", pour: "Elie", regle: "aucune règle ne s’applique" },
};

/** The same rules as CATS, as one SQL CASE over the `courriels` row aliased `a`. */
export const catSql = (a: string) => `case
  when ${a}.boite = 'achats@brevane-fc.fr' or ${a}.de like '%.example' then 'fournisseur'
  when ${a}.corps ilike '%autre dépanneur%' or ${a}.corps ilike '%ne plus envoyer personne%' then 'parti'
  when ${a}.corps ilike '%concurrent%' or ${a}.corps ilike '%autre devis%' then 'devis_menace'
  when ${a}.objet ilike '%facture%' or ${a}.corps ilike '%facture%' then 'facture'
  when ${a}.corps ilike '%inadmissible%' or ${a}.corps ilike '%plus sous contrat%' or ${a}.corps ilike '%réclamation%' then 'reclamation'
  when ${a}.corps ilike '%pièce%' then 'relance_piece'
  when ${a}.corps ilike '%toujours personne%' or ${a}.corps ilike '%rappeler%' or ${a}.corps ilike '%sans nouvelles%'
    or ${a}.objet ilike '%relance%' or ${a}.objet ilike '%toujours personne%' then 'relance_heure'
  when ${a}.boite = 'devis@brevane-fc.fr' or ${a}.objet ilike '%devis%' or ${a}.corps ilike '%devis%' or ${a}.corps ilike '%chiffrage%' then 'devis'
  when ${a}.boite like 'sav%' then 'panne'
  else 'autre' end`;

/** An e-mail is incoming when its sender is not a Brévane address. */
export const ENTRANT = (a: string) => `${a}.de not like '%@brevane-fc.fr'`;
/** Known client for a sender address (clients.email is not unique: take the first reference). */
export const CLIENT_DE = (a: string) => `left join lateral (select client_ref, nom, site from clients where lower(email) = lower(${a}.de) order by client_ref limit 1) cl on true`;

/** Invoice number quoted in a subject (Sage "FA2026-011846", EBP "LY-F2026-03811"): identifies the client when the sender's address is unknown. */
export const NUM_FACTURE = "(LY-F[0-9]{4}-[0-9]+|FA[0-9]{4}-[0-9]+)";

export type Msg = {
  id: string; thread: string; boite: string; date: string; de: string; objet: string; corps: string; cat: Cat;
  client_ref: string | null; client_nom: string | null; sans_reponse: boolean;
};
export type Boite = { boite: string; recus: number; envoyes: number; recus15: number };
export type MessagesData = {
  du: string; au: string;
  recents: Msg[];                              // incoming messages of the last 15 days, newest first
  parCat: { cat: Cat; n: number }[];           // same window, per category
  sans48: { cat: Cat; n: number }[];           // threads whose last message is the client's, older than 48 h (whole table)
  aValider: Msg[];                             // unanswered messages Elie offers to reply to
  autresSansReponse: number;
  stats: { total: number; entrants: number; boites: number; debut: string; fils: number };
  boites: Boite[];
  journal: Record<string, Action>;
};

const PRIORITE: [Cat, number][] = [["facture", 2], ["reclamation", 2], ["relance_heure", 2], ["relance_piece", 1], ["panne", 1]];

export async function getMessages(): Promise<MessagesData> {
  const [recents, sans48, [stats], boites, journal] = await Promise.all([
    q<Msg>(`select m.id, m.thread, m.boite, to_char(m.date, 'YYYY-MM-DD"T"HH24:MI') as date, m.de, m.objet, m.corps, ${catSql("m")} as cat,
        coalesce(cl.client_ref, cf.client_ref) as client_ref, coalesce(cl.nom, cf.nom) as client_nom,
        not exists (select 1 from courriels r where r.thread = m.thread and r.de like '%@brevane-fc.fr' and r.date > m.date) as sans_reponse
      from courriels m ${CLIENT_DE("m")}
        left join factures f on cl.client_ref is null and f.numero = substring(m.objet from '${NUM_FACTURE}')
        left join clients cf on cf.client_ref = f.client_ref
      where ${ENTRANT("m")} and m.date >= $1::date - 14 and m.date < $1::date + 1 order by m.date desc`, [AUJOURDHUI]),
    q<{ cat: Cat; n: number }>(`select cat, count(*)::int as n from (
        select distinct on (m.thread) m.de, m.date, ${catSql("m")} as cat from courriels m order by m.thread, m.date desc) m
      where ${ENTRANT("m")} and cat <> 'fournisseur' and m.date < $1::date - 1 group by 1 order by 2 desc`, [AUJOURDHUI]),
    q<MessagesData["stats"]>(`select count(*)::int as total, count(*) filter (where ${ENTRANT("m")})::int as entrants,
        count(distinct boite)::int as boites, min(date)::date::text as debut, count(distinct thread)::int as fils from courriels m`),
    q<Boite>(`select boite, count(*) filter (where ${ENTRANT("m")})::int as recus, count(*) filter (where not ${ENTRANT("m")})::int as envoyes,
        count(*) filter (where ${ENTRANT("m")} and m.date >= $1::date - 14)::int as recus15 from courriels m group by 1 order by 2 desc`, [AUJOURDHUI]),
    actions("messages:"),
  ]);
  const n: Partial<Record<Cat, number>> = {};
  for (const m of recents) n[m.cat] = (n[m.cat] ?? 0) + 1;
  const parCat = (Object.keys(n) as Cat[]).map((cat) => ({ cat, n: n[cat]! })).sort((a, b) => b.n - a.n);
  const ouverts = recents.filter((m) => m.sans_reponse && PRIORITE.some(([c]) => c === m.cat));
  const aValider = PRIORITE.flatMap(([cat, k]) => ouverts.filter((m) => m.cat === cat).slice(0, k));
  const d0 = new Date(AUJOURDHUI + "T00:00:00Z"); d0.setUTCDate(d0.getUTCDate() - 14);
  return { du: d0.toISOString().slice(0, 10), au: AUJOURDHUI, recents, parCat, sans48, aValider, autresSansReponse: ouverts.length - aValider.length, stats, boites, journal };
}

/** Decision cards of the "À décider" tab; the key carries the newest message so a new one reopens the card. */
export function decisions(d: MessagesData) {
  const de = (cat: Cat) => d.recents.filter((m) => m.cat === cat);
  const partis = de("parti"), menaces = de("devis_menace"), n48 = d.sans48.reduce((s, x) => s + x.n, 0);
  return [
    partis.length ? { cle: `messages:dec:parti:${partis[0].id}`, kind: "parti" as const, n: partis.length, msgs: partis } : null,
    menaces.length ? { cle: `messages:dec:devis:${menaces[0].id}`, kind: "devis" as const, n: menaces.length, msgs: menaces } : null,
    n48 ? { cle: `messages:dec:sans48:${n48}`, kind: "sans48" as const, n: n48, msgs: [] as Msg[] } : null,
  ].filter((x) => x != null);
}

/** Open items of the Messages board (sidebar counter): decisions not handled + replies not validated. */
export async function messagesCount(): Promise<number> {
  const d = await getMessages();
  return decisions(d).filter((x) => !d.journal[x.cle]).length + d.aValider.filter((m) => !d.journal[`messages:val:${m.id}`]).length;
}
