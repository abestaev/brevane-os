import { q } from "@/lib/db";
import { job as getJob } from "@/lib/jobs";
import { json, fail, options } from "@/lib/http";
import { transcribe, chatJSON } from "@/lib/mistral";
import { totaux, grille, heuresFacturees, type Ligne } from "@/lib/tarifs";

export const OPTIONS = options;
export const maxDuration = 60;

type Extraction = { resume: string; pieces: { ref: string; quantite: number }[]; minutes_supplementaires: number };

/** Complément dicté ou écrit par le technicien : pièces et temps en plus, ajoutés à la facture en cours selon les mêmes règles. */
export async function POST(req: Request) {
  try {
    const fd = await req.formData();
    const job = await getJob(String(fd.get("planif_id") ?? ""));
    if (!job) return json({ error: "Intervention introuvable" }, 404);
    let actuelle: { lignes: Ligne[]; regle?: string };
    try { actuelle = JSON.parse(String(fd.get("facture") ?? "")); } catch { return json({ error: "facture manquante" }, 400); }
    if (!Array.isArray(actuelle?.lignes)) return json({ error: "facture manquante" }, 400);

    const audio = fd.get("audio");
    let transcript = String(fd.get("text") ?? "").trim();
    if (audio && typeof audio !== "string" && audio.size > 0) transcript = await transcribe(audio, (audio as File).name || "note.m4a");
    if (!transcript) return json({ error: "Rien n'a été entendu. Réessayez en parlant plus près du téléphone." }, 400);

    const marque = job.equipement?.marque ?? null;
    const cands = await q<{ ref: string; libelle: string; prix_vente_ht: number }>(
      `select ref, libelle, prix_vente_ht from catalogue
       where ($1::text is not null and marque = $1) or ref like '%-UNI-%' order by ref`, [marque]);
    const byRef = new Map(cands.map((c) => [c.ref, c]));

    const system = `Tu es l'assistant administratif de Brévane Froid & Cuisine. Un technicien frigoriste a déjà dicté son compte rendu ;
il dicte maintenant un COMPLÉMENT à ajouter à sa facture. Tu extrais UNIQUEMENT ce qui est dit, sans inventer.
Réponds en JSON strict avec les clés :
- "resume": une phrase courte décrivant ce qui est ajouté.
- "pieces": pièces à AJOUTER, [{"ref": <ref EXACTE de la liste>, "quantite": n}]. Choisis la ref la plus proche dans la liste. [] si aucune.
- "minutes_supplementaires": temps de travail EN PLUS, en minutes (entier), 0 s'il n'en parle pas.`;
    const user = `Équipement : ${job.equipement ? `${job.equipement.type} ${job.equipement.marque} ${job.equipement.modele}` : "non précisé"}.
Facture actuelle : ${actuelle.lignes.map((l) => `${l.libelle} × ${l.quantite}`).join(" ; ") || "vide"}.
Pièces possibles (ref | libellé) :
${cands.map((c) => `${c.ref} | ${c.libelle}`).join("\n")}

Complément dicté :
"""${transcript}"""`;
    const x = await chatJSON<Extraction>(system, user);

    const formule = job.contrat?.formule ?? null;
    const lignes: Ligne[] = actuelle.lignes.map((l) => ({ ...l }));
    const ajouts: string[] = [];
    const notes: string[] = [];

    for (const p of x.pieces ?? []) {
      const c = byRef.get(p.ref);
      if (!c) continue;
      const qte = Math.max(1, Math.round(Number(p.quantite) || 1));
      const deja = lignes.find((l) => l.ref === c.ref);
      if (deja) deja.quantite += qte;
      // Mêmes conditions que la facture d'origine : pièces incluses pour un contrat Premium.
      else lignes.push({ libelle: c.libelle.trim(), ref: c.ref, quantite: qte, prix_unitaire_ht: formule === "Premium" ? 0 : Number(c.prix_vente_ht), total_ht: 0 });
      ajouts.push(`${qte} × ${c.libelle.trim()}`);
    }

    const minutes = Math.max(0, Math.round(Number(x.minutes_supplementaires) || 0));
    if (minutes > 0) {
      const heures = Math.ceil(minutes / 30) / 2; // par demi-heure entamée
      const mo = lignes.find((l) => !l.ref && /^Main d.œuvre/i.test(l.libelle));
      const revisite = job.type === "revisite";
      const facturable = !formule || (formule === "Essentiel" && !revisite);
      if (mo) {
        mo.quantite += heures;
        mo.libelle = `Main d'œuvre (${mo.quantite} h)`;
        ajouts.push(`${heures} h de main-d'œuvre`);
      } else if (facturable) {
        const h = heuresFacturees(minutes);
        lignes.push({ libelle: `Main d'œuvre (${h} h)`, ref: null, quantite: h, prix_unitaire_ht: grille(job.agence).horaire, total_ht: 0 });
        ajouts.push(`${h} h de main-d'œuvre`);
      } else {
        notes.push("temps en plus non facturé : main d'œuvre incluse");
      }
    }

    if (ajouts.length === 0) {
      return json({ error: notes.length ? `Rien à ajouter (${notes[0]}).` : "Je n'ai rien trouvé à ajouter. Citez la pièce ou le temps en plus." }, 400);
    }
    const regle = [actuelle.regle, ...notes].filter(Boolean).join(" · ");
    return json({ transcript, resume: x.resume, ajouts, facture: totaux(lignes, regle) });
  } catch (e) { return fail(e); }
}
