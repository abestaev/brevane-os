import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";
import { chatText } from "@/lib/mistral";
import { facturesDues } from "@/lib/recouvrement";
import { eur, dateFr } from "@/lib/fmt";

export const OPTIONS = options;
export const maxDuration = 60;

// action "brouillon": Mistral drafts a reminder from the client's real overdue invoices.
// action "valider": logs the reminder and increments nb_relances on those invoices.
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const [c] = await q<{ nom: string; enseigne: string | null; site: string }>(
      `select nom, enseigne, site from clients where client_ref = $1`, [b.client_ref]);
    if (!c) return json({ error: "Client introuvable" }, 404);
    const fs = await facturesDues(b.client_ref);
    const total = fs.reduce((s, f) => s + f.montant_ttc, 0);

    if (b.action === "valider") {
      await q(`insert into relances(client_ref, factures, montant_ttc, canal, message) values ($1,$2,$3,$4,$5)`,
        [b.client_ref, fs.map((f) => f.numero), total, b.canal ?? "email", b.message ?? null]);
      await q(`update factures set nb_relances = nb_relances + 1 where numero = any($1)`, [fs.map((f) => f.numero)]);
      return json({ ok: true, factures: fs.length, total });
    }

    const maxRel = Math.max(0, ...fs.map((f) => f.nb_relances));
    const maxRet = Math.max(0, ...fs.map((f) => f.retard));
    const ton = maxRel === 0 && maxRet < 30 ? "premier rappel cordial" : maxRel < 2 && maxRet < 90 ? "relance ferme et courtoise"
      : "dernière relance avant mise en demeure, ferme, proposer un échéancier";
    const lignes = fs.map((f) => `- ${f.numero} du ${dateFr(f.date_facture)} (${f.nature}), échue le ${dateFr(f.date_echeance)}, ${eur(f.montant_ttc, 2)} TTC, ${f.nb_relances} relance(s)`).join("\n");
    const message = await chatText(
      `Tu rédiges des e-mails de relance de paiement pour Brévane Froid & Cuisine (froid commercial, ${c.site === "Vénissieux" ? "agence de Lyon" : "siège de Gennevilliers"}).
Français, vouvoiement, court (120 mots max hors tableau), concret. Contexte à NE PAS mentionner : l'entreprise est en procédure de sauvegarde.
Inclus : objet, rappel des factures (liste fournie, ne pas inventer), total dû, demande de règlement sous 8 jours par virement,
proposition d'appeler le service comptabilité si une facture est contestée. Signe "Service recouvrement — Brévane Froid & Cuisine". Pas de markdown gras.`,
      `Client : ${c.nom}${c.enseigne ? ` (enseigne ${c.enseigne})` : ""}. Ton : ${ton}.\nFactures échues :\n${lignes}\nTotal dû : ${eur(total, 2)} TTC.`);
    return json({ message, factures: fs, total, ton });
  } catch (e) { return fail(e); }
}
