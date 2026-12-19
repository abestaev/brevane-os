import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";
import { chatText } from "@/lib/mistral";
import { catSql, CATS, CLIENT_DE, ENTRANT, NUM_FACTURE, type Cat } from "@/lib/messages";
import { eur, dateFr } from "@/lib/fmt";

export const OPTIONS = options;
export const maxDuration = 60;

type Row = { id: string; thread: string; boite: string; date: string; de: string; objet: string; corps: string; cat: Cat;
  client_ref: string | null; nom: string | null; site: string | null };

// POST { id } : Mistral drafts a reply to one real incoming e-mail, from the message, its thread and what the database
// knows about the sender (contract, planned visits, disputed invoice). Nothing is sent; validation goes to /api/action.
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const [m] = await q<Row>(`select m.id, m.thread, m.boite, m.date::text, m.de, m.objet, m.corps, ${catSql("m")} as cat, cl.client_ref, cl.nom, cl.site
      from courriels m ${CLIENT_DE("m")} where m.id = $1 and ${ENTRANT("m")}`, [String(b.id ?? "")]);
    if (!m) return json({ error: "Message introuvable" }, 404);

    const numero = (m.objet + " " + m.corps).match(new RegExp(NUM_FACTURE))?.[1];
    const factures = numero ? await q<{ numero: string; nature: string; montant_ttc: number; date_facture: string; client_ref: string; nom: string | null; site: string | null }>(
      `select f.numero, f.nature, f.montant_ttc::float, f.date_facture::text, f.client_ref, c.nom, c.site from factures f left join clients c using (client_ref) where f.numero = $1`, [numero]) : [];
    // Sender address unknown: the disputed invoice tells who the client is.
    if (!m.client_ref && factures[0]) { m.client_ref = factures[0].client_ref; m.nom = factures[0].nom; m.site = factures[0].site; }
    const [fil, contrats, planif] = await Promise.all([
      q<{ date: string; de: string; corps: string }>(`select date::text, de, corps from courriels where thread = $1 and date < $2::timestamp order by date desc limit 3`, [m.thread, m.date]),
      m.client_ref ? q<{ formule: string; statut: string; date_fin: string | null }>(
        `select formule, statut, date_fin::text from contrats where client_ref = $1 order by (statut = 'actif') desc, date_fin desc nulls last limit 1`, [m.client_ref]) : [],
      m.client_ref ? q<{ date_prevue: string; creneau_prevu: string | null; type: string; statut: string; piece_attendue: string | null }>(
        `select date_prevue::text, creneau_prevu, type, statut, piece_attendue from planif where client_ref = $1 order by date_prevue limit 3`, [m.client_ref]) : [],
    ]);

    const faits = [
      `Boîte de réception : ${m.boite}. Catégorie détectée : ${CATS[m.cat].label}.`,
      m.nom ? `Client identifié dans la base : ${m.nom} (agence de ${m.site === "Vénissieux" ? "Lyon" : "Paris"}).` : "Expéditeur absent du fichier clients.",
      contrats[0] ? `Contrat de maintenance : formule ${contrats[0].formule}, statut ${contrats[0].statut}${contrats[0].date_fin ? `, fin le ${dateFr(contrats[0].date_fin)}` : ""}.` : m.client_ref ? "Aucun contrat de maintenance en base pour ce client." : "",
      planif.length ? "Passages planifiés : " + planif.map((p) => `${dateFr(p.date_prevue)}${p.creneau_prevu ? ` (${p.creneau_prevu})` : ""}, ${p.type}, ${p.statut}${p.piece_attendue ? `, pièce attendue ${p.piece_attendue}` : ""}`).join(" ; ") + "."
        : "Aucun passage planifié en base pour ce client cette semaine.",
      factures[0] ? `Facture citée : ${factures[0].numero} du ${dateFr(factures[0].date_facture)}, nature ${factures[0].nature}, ${eur(factures[0].montant_ttc, 2)} TTC.` : numero ? `Facture citée ${numero} : introuvable en base.` : "",
      fil.length ? "Messages précédents du fil (du plus récent au plus ancien) :\n" + fil.map((f) => `- ${dateFr(f.date)} de ${f.de} : ${f.corps.trim().replace(/\s+/g, " ").slice(0, 300)}`).join("\n") : "",
    ].filter(Boolean).join("\n");

    const message = await chatText(
      `Tu es Elie, l'assistant qui prépare les réponses aux courriels reçus sur les boîtes communes de Brévane Froid & Cuisine (froid commercial et cuisines professionnelles, agences de Paris et de Lyon).
Rédige la réponse au message du client. Français, vouvoiement, 90 mots maximum, concret, sans formule creuse. Pas de markdown.
N'utilise QUE les faits fournis : n'invente ni date, ni créneau, ni nom de technicien, ni montant. Si aucun passage n'est planifié, engage-toi seulement à rappeler sous 24 heures ouvrées avec un créneau.
Pour une facture contestée : annonce une vérification au regard du contrat sous 48 heures, sans promettre d'avoir. Pour un client parti ou mécontent : présente des excuses sobres et propose un rappel par un responsable.
Contexte à NE PAS mentionner : l'entreprise est en procédure de sauvegarde.
Première ligne : "Objet : ...". Signe "Le service SAV — Brévane Froid & Cuisine", ou "Le service comptabilité" pour compta@, ou "Le service devis" pour devis@.`,
      `Message reçu le ${dateFr(m.date)} de ${m.de}\nObjet : ${m.objet}\n${m.corps.trim()}\n\nFaits connus :\n${faits}`);
    return json({ message, client_ref: m.client_ref, cat: m.cat });
  } catch (e) { return fail(e); }
}
