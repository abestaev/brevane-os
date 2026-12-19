import { json, fail, options } from "@/lib/http";
import { chatText } from "@/lib/mistral";
import { eur } from "@/lib/fmt";
import { getCompte, FORMULES, type FormuleKey } from "@/lib/clients-liste";

export const OPTIONS = options;
export const maxDuration = 60;

const jour = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "date inconnue");

// POST { client_ref } : Lise (Mistral Medium) drafts the commercial message this account calls for, from its real figures.
// Which message (contract proposal or renewal letter) is decided here from the account's state, never by the browser.
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (typeof b.client_ref !== "string") return json({ error: "client_ref manquant" }, 400);
    const c = await getCompte(b.client_ref);
    if (!c) return json({ error: "Client introuvable" }, 404);
    if (!c.action) return json({ error: "Aucune proposition ni renouvellement à préparer pour ce compte." }, 400);

    const agence = c.site === "Vénissieux" ? "agence de Lyon (Vénissieux)" : "agence de Paris (Gennevilliers)";
    const signataire = c.commercial ?? "Le service commercial";
    const formule: FormuleKey = c.action === "proposition" ? "Confort" : (c.formule ?? "Confort");
    const g = FORMULES[formule];
    const nbEq = c.action === "renouvellement" ? c.nb_eq_contrat || c.nb_eq : c.nb_eq;
    const prix = c.tarif != null
      ? `${eur(c.tarif)} HT par an pour ${nbEq} équipement${nbEq > 1 ? "s" : ""} (${eur(g.base)} + ${eur(g.parEq)} par équipement, tarif 2026)`
      : `${eur(g.base)} + ${eur(g.parEq)} par équipement HT par an (tarif 2026) ; le nombre d'équipements reste à confirmer, ne donne pas de total`;
    const histo = `Sur les 12 derniers mois : ${c.pannes} panne${c.pannes > 1 ? "s" : ""} signalée${c.pannes > 1 ? "s" : ""}${c.derniere_panne ? `, la dernière le ${jour(c.derniere_panne)}` : ""} ; ${c.nb_interv} intervention${c.nb_interv > 1 ? "s" : ""} facturée${c.nb_interv > 1 ? "s" : ""} pour ${eur(c.fact_interv)} HT.`;
    const qui = `Client : ${c.nom}${c.segment ? ` (${c.segment.toLowerCase()})` : ""}${c.ville ? `, ${c.ville}` : ""}.`;

    const user = c.action === "proposition"
      ? `Type : proposition d'un contrat de maintenance Confort à un client qui n'a aucun contrat et nous appelle à chaque panne.
${qui}
${histo}
Contrat Confort proposé : ${prix}.
Ce que couvre Confort : ${g.couverture}.
Angle : comparer ce que le client a payé en interventions avec le prix du contrat, sans exagérer ; proposer d'envoyer le contrat.`
      : `Type : courrier de renouvellement d'un contrat de maintenance arrivé à échéance. La proposition de renouvellement n'a pas été envoyée à temps : c'est notre oubli, à reconnaître en une phrase, sans s'étendre.
${qui}
Contrat échu : formule ${formule}, ${c.nb_eq_contrat ?? nbEq} équipement(s), ${eur(c.prix_annuel_ht)} HT par an, terminé le ${jour(c.date_fin)}.
${histo}
Renouvellement proposé : contrat ${formule} au tarif catalogue 2026, ${prix}. Donne ce prix tel quel, sans dire qu'il est identique à l'ancien.
Ce que couvre ${formule} : ${g.couverture}.
Angle : reprendre la couverture sans délai ; proposer d'envoyer le contrat à signer.`;

    const message = await chatText(
      `Tu es Lise, assistante commerciale de Brévane Froid & Cuisine (maintenance de froid commercial et de cuisines professionnelles, ${agence}).
Tu rédiges un court message commercial en français : vouvoiement, 90 à 130 mots, ton direct et cordial, phrases simples, sans jargon, sans markdown ni gras.
N'utilise que les chiffres fournis et n'en invente aucun. Ne qualifie pas les prix (ni "avantageux", ni "économies" chiffrées). Ne promets rien qui ne figure pas dans la couverture fournie. Ne mentionne jamais la procédure de sauvegarde.
Première ligne : "Objet : …". Commence par "Bonjour,". Termine le corps par une question simple qui appelle une réponse.
Dernière ligne, seule, après une ligne vide : "${signataire} — Brévane Froid & Cuisine".`, user);

    return json({ message: message.trim(), type: c.action, formule, tarif: c.tarif, signataire });
  } catch (e) { return fail(e); }
}
