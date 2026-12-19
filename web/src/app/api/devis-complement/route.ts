import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";
import { transcribe, chatJSON } from "@/lib/mistral";
import { grille, heuresFacturees } from "@/lib/tarifs";
import { ficheClient } from "@/lib/client";
import { CONTRATS, OBJETS_MATERIEL, REMISE_MAX, chiffrer, lignesContrat, type FormuleContrat, type LigneDevis } from "@/lib/commerce";

export const OPTIONS = options;
export const maxDuration = 60;

type Ajout = {
  type: "contrat" | "materiel" | "piece" | "main_oeuvre" | "deplacement" | "etancheite";
  formule?: FormuleContrat | null; nb_equipements?: number | null; objet?: string | null; ref?: string | null;
  quantite?: number | null; heures?: number | null;
};
type Extraction = { resume: string; ajouts: Ajout[]; remise_pct: number | null };

/** Complément dicté ou écrit par le commercial : éléments ajoutés au devis en cours, chiffrés par les règles Brévane. */
export async function POST(req: Request) {
  try {
    const fd = await req.formData();
    const fiche = await ficheClient(String(fd.get("client_ref") ?? ""));
    if (!fiche) return json({ error: "Client introuvable" }, 404);
    let actuel: { objet?: string; formule?: FormuleContrat | null; remise_pct?: number; regle?: string; lignes: LigneDevis[] };
    try { actuel = JSON.parse(String(fd.get("devis") ?? "")); } catch { return json({ error: "devis manquant" }, 400); }
    if (!Array.isArray(actuel?.lignes)) return json({ error: "devis manquant" }, 400);

    const audio = fd.get("audio");
    let transcript = String(fd.get("text") ?? "").trim();
    if (audio && typeof audio !== "string" && audio.size > 0) transcript = await transcribe(audio, (audio as File).name || "note.m4a");
    if (!transcript) return json({ error: "Rien n'a été entendu. Réessayez en parlant plus près du téléphone." }, 400);

    // Pièces proposables : celles des marques du parc du client, plus les pièces universelles.
    const marques = [...new Set(fiche.equipements.map((e) => e.marque).filter(Boolean))];
    const cands = await q<{ ref: string; libelle: string; prix_vente_ht: number }>(
      `select ref, libelle, prix_vente_ht from catalogue where marque = any($1::text[]) or ref like '%-UNI-%' order by ref limit 400`, [marques]);
    const byRef = new Map(cands.map((c) => [c.ref, c]));

    const system = `Tu es l'assistant de l'administration des ventes de Brévane Froid & Cuisine. Un commercial a déjà préparé un devis ;
il dicte maintenant un COMPLÉMENT. Tu extrais UNIQUEMENT ce qui est dit, sans inventer et sans donner de prix.
Réponds en JSON strict avec les clés :
- "resume": une phrase courte décrivant ce qui est ajouté.
- "ajouts": liste d'éléments à AJOUTER, chacun avec "type" parmi :
  * "contrat" + "formule" ("Essentiel" | "Confort" | "Premium") + "nb_equipements" (nombre s'il est dit, sinon null) ;
  * "materiel" + "objet" (un parmi ${JSON.stringify(OBJETS_MATERIEL)}) + "quantite" ;
  * "piece" + "ref" (ref EXACTE de la liste de pièces) + "quantite" ;
  * "main_oeuvre" + "heures" (nombre d'heures) ;
  * "deplacement" (forfait de déplacement) ;
  * "etancheite" (contrôle d'étanchéité réglementaire) + "quantite".
  Traite CHAQUE élément cité, même quand la phrase en contient plusieurs ou parle aussi de remise. [] si rien n'est à ajouter.
- "remise_pct": nouvelle remise en pourcentage si le commercial en annonce une, sinon null.`;
    const user = `Client : ${fiche.client.nom} (${fiche.client.ville ?? ""}), ${fiche.equipements.length} équipement(s).
Devis actuel : ${actuel.lignes.map((l) => `${l.libelle} × ${l.quantite}`).join(" ; ") || "vide"}.
Pièces possibles (ref | libellé) :
${cands.map((c) => `${c.ref} | ${c.libelle}`).join("\n")}

Complément du commercial :
"""${transcript}"""`;
    const x = await chatJSON<Extraction>(system, user);

    const g = grille(fiche.client.site);
    let lignes: LigneDevis[] = actuel.lignes.filter((l) => !l.remise).map((l) => ({ ...l }));
    let formule: FormuleContrat | null = actuel.formule && actuel.formule in CONTRATS ? actuel.formule : null;
    const ajouts: string[] = [];
    const notes: string[] = [];
    const n = (v: unknown, d = 1) => Math.max(1, Math.round(Number(v) || d));

    for (const a of x.ajouts ?? []) {
      if (a.type === "contrat" && a.formule && a.formule in CONTRATS) {
        // Un seul contrat par devis : le nouveau remplace l'ancien.
        lignes = lignes.filter((l) => !l.remisable);
        formule = a.formule;
        const nb = Number(a.nb_equipements) > 0 ? Number(a.nb_equipements) : Math.max(1, fiche.equipements.length);
        lignes.push(...lignesContrat(formule, nb));
        ajouts.push(`Contrat ${formule} (${nb} équipement${nb > 1 ? "s" : ""})`);
        notes.push(`${formule} : ${CONTRATS[formule].couverture}`);
      } else if (a.type === "materiel" && a.objet && OBJETS_MATERIEL.includes(a.objet)) {
        const med = (agence: string | null) => q<{ med: number | null; n: number }>(
          `select percentile_cont(0.5) within group (order by montant_ht) as med, count(*)::int as n
           from devis_hist where objet = $1 and statut = 'accepte' and ($2::text is null or agence = $2)`, [a.objet, agence]);
        let [h] = await med(fiche.client.site);
        if (!h?.med || h.n < 5) [h] = await med(null);
        if (!h?.med) continue;
        const qte = n(a.quantite);
        lignes.push({ libelle: `${a.objet} — fourniture et pose`, ref: null, quantite: qte, prix_unitaire_ht: Math.round(Number(h.med)), total_ht: 0 });
        ajouts.push(`${qte} × ${a.objet}`);
        notes.push(`${a.objet} : prix indicatif, médiane de ${h.n} devis acceptés, à affiner par l'ADV`);
      } else if (a.type === "piece" && a.ref && byRef.has(a.ref)) {
        const c = byRef.get(a.ref)!;
        const qte = n(a.quantite);
        const deja = lignes.find((l) => l.ref === c.ref);
        if (deja) deja.quantite += qte;
        else lignes.push({ libelle: c.libelle.trim(), ref: c.ref, quantite: qte, prix_unitaire_ht: Number(c.prix_vente_ht), total_ht: 0 });
        ajouts.push(`${qte} × ${c.libelle.trim()}`);
      } else if (a.type === "main_oeuvre") {
        const h = heuresFacturees((Number(a.heures) || 1) * 60);
        lignes.push({ libelle: `Main-d'œuvre (${h} h, tarif ${g.zone})`, ref: null, quantite: h, prix_unitaire_ht: g.horaire, total_ht: 0 });
        ajouts.push(`${h} h de main-d'œuvre`);
      } else if (a.type === "deplacement") {
        lignes.push({ libelle: `Déplacement (forfait ${g.zone})`, ref: null, quantite: 1, prix_unitaire_ht: g.deplacement, total_ht: 0, fixe: true });
        ajouts.push("Déplacement");
      } else if (a.type === "etancheite") {
        // Le contrôle d'étanchéité est inclus dans les trois formules de contrat : on ne le facture pas en plus.
        if (lignes.some((l) => l.remisable) || (x.ajouts ?? []).some((b) => b.type === "contrat")) {
          notes.push("contrôle d'étanchéité non ajouté : il est inclus dans le contrat");
          continue;
        }
        const qte = n(a.quantite);
        lignes.push({ libelle: "Contrôle d'étanchéité réglementaire (forfait)", ref: null, quantite: qte, prix_unitaire_ht: g.etancheite, total_ht: 0 });
        ajouts.push(`${qte} × contrôle d'étanchéité`);
      }
    }

    const remiseDite = x.remise_pct != null && Number.isFinite(Number(x.remise_pct));
    const aContrat = lignes.some((l) => l.remisable);
    let remise = Number(actuel.remise_pct) || 0;
    if (remiseDite) {
      if (aContrat) {
        remise = Math.min(REMISE_MAX, Math.max(0, Number(x.remise_pct)));
        ajouts.push(`Remise ${remise} %`);
        if (Number(x.remise_pct) > REMISE_MAX) notes.push(`remise ramenée à ${REMISE_MAX} % (maximum autorisé)`);
      } else {
        notes.push("remise non appliquée : elle ne porte que sur les contrats");
      }
    }
    if (ajouts.length === 0) {
      return json({ error: notes.length ? `Rien à ajouter (${notes[0]}).` : "Je n'ai rien trouvé à ajouter. Dites par exemple « ajoute deux heures de main-d'œuvre »." }, 400);
    }

    const c = chiffrer(lignes, aContrat ? remise : 0);
    const regle = [actuel.regle, ...notes].filter(Boolean).join(" · ");
    return json({ transcript, resume: x.resume, ajouts,
      devis: { ...actuel, formule: aContrat ? formule : null, remise_max: aContrat ? REMISE_MAX : 0, regle, ...c } });
  } catch (e) { return fail(e); }
}
