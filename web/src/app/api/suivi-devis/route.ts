import { json, fail, options } from "@/lib/http";
import { chatText } from "@/lib/mistral";
import { devisPourBrouillon } from "@/lib/suivi-devis";
import { eur, dateFr } from "@/lib/fmt";

export const OPTIONS = options;
export const maxDuration = 60;

// POST { devis_id } : Mistral drafts the cover note (quote not sent yet) or the follow-up (quote sent, no answer)
// from the real quote. Nothing is sent or stored here: validation goes to the shared journal through /api/action.
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (typeof b.devis_id !== "string" || !b.devis_id) return json({ error: "devis_id manquant" }, 400);
    const d = await devisPourBrouillon(b.devis_id);
    if (!d) return json({ error: "Devis introuvable" }, 404);
    if (d.statut !== "a_envoyer" && d.statut !== "en_attente") return json({ error: "Ce devis est déjà conclu." }, 409);

    const envoi = d.statut === "a_envoyer" && !d.etatJournal;
    const agence = d.agence === "Vénissieux" ? "agence de Lyon" : "siège de Gennevilliers";
    const system = `Tu rédiges des e-mails commerciaux courts pour Brévane Froid & Cuisine (froid commercial et cuisines professionnelles, ${agence}).
Français, vouvoiement, 90 mots maximum, concret, sans formule creuse. Contexte à NE PAS mentionner : l'entreprise est en procédure de sauvegarde.
N'invente rien : ni remise, ni délai de livraison, ni prix, ni détail technique absents des données fournies. Reprends le numéro du devis, son objet et son montant HT tels quels.
Commence par une ligne "Objet : …", puis le message. Signe "${d.redacteur}, Brévane Froid & Cuisine". Pas de markdown, pas de gras.`;
    const faits = `Client : ${d.nom}${d.enseigne ? ` (enseigne ${d.enseigne})` : ""}.
Devis ${d.devis_id} : ${d.objet}, ${eur(d.montant_ht)} HT.
Demande reçue le ${dateFr(d.date_demande)}${d.intervention_liee ? `, à la suite de l'intervention ${d.intervention_liee}` : ""}.`;
    const user = envoi
      ? `${faits}
Le devis n'est pas encore parti (${d.age} jour${d.age > 1 ? "s" : ""} depuis la demande).
Rédige le message d'accompagnement qui part avec le devis${d.age > 2 ? ", avec un mot bref pour le délai de réponse" : ""}. Propose un appel dans la semaine pour répondre aux questions.`
      : `${faits}
${d.date_envoi ? `Devis envoyé le ${dateFr(d.date_envoi)}, il y a ${d.age} jour${d.age > 1 ? "s" : ""}, sans réponse à ce jour.` : "Devis envoyé récemment, sans réponse à ce jour."}
Rédige ${d.age > 30 ? "une dernière relance courtoise : demande si le projet est toujours d'actualité et propose un appel" : d.age > 14 ? "une deuxième relance cordiale : propose d'ajuster le devis ou d'en parler au téléphone" : "une première relance cordiale : demande si la proposition convient et propose d'en parler"}.`;

    const message = (await chatText(system, user)).trim();
    return json({ message, kind: envoi ? "envoi" : "relance", devis_id: d.devis_id });
  } catch (e) { return fail(e); }
}
