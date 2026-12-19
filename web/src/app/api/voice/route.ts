import { q } from "@/lib/db";
import { job as getJob } from "@/lib/jobs";
import { json, fail, options } from "@/lib/http";
import { transcribe, chatJSON } from "@/lib/mistral";
import { facture, totaux, grille, heuresFacturees, type Ligne, type Piece } from "@/lib/tarifs";

export const OPTIONS = options;
export const maxDuration = 60;

type Extraction = {
  resume: string;
  duree_sur_site_min: number;
  resultat: "resolu" | "piece_a_commander" | "devis_a_faire" | "non_resolu";
  pieces_posees: { ref: string; quantite: number }[];
  devis: null | {
    objet: string;
    remplacement_equipement: boolean;
    pieces: { ref: string; quantite: number }[];
    main_oeuvre_heures: number;
  };
};

const OBJETS = [
  "Réparation lourde", "Remplacement équipement", "Remplacement vitrine réfrigérée", "Remplacement armoire réfrigérée",
  "Remplacement chambre froide positive", "Remplacement chambre froide négative", "Remplacement groupe de condensation",
  "Remplacement saladette / table réfrigérée", "Remplacement cellule de refroidissement", "Contrat de maintenance",
];

export async function POST(req: Request) {
  try {
    const fd = await req.formData();
    const planif_id = String(fd.get("planif_id") ?? "");
    const job = await getJob(planif_id);
    if (!job) return json({ error: "Intervention introuvable" }, 404);

    // 1. Transcript: Voxtral for audio, or the typed text.
    const audio = fd.get("audio");
    let transcript = String(fd.get("text") ?? "").trim();
    if (audio && typeof audio !== "string" && audio.size > 0) {
      transcript = await transcribe(audio, (audio as File).name || "note.m4a");
    }
    if (!transcript) return json({ error: "Rien n'a été entendu. Réessayez en parlant plus près du téléphone." }, 400);

    // 2. Candidate parts: the equipment brand + universal parts + the part we were waiting for.
    const marque = job.equipement?.marque ?? null;
    const cands = await q<{ ref: string; libelle: string; prix_vente_ht: number }>(
      `select ref, libelle, prix_vente_ht from catalogue
       where ($1::text is not null and marque = $1) or ref like '%-UNI-%' or ref = $2 order by ref`,
      [marque, job.piece_attendue_ref]);
    const byRef = new Map(cands.map((c) => [c.ref, c]));

    // 3. Mistral extracts structure only. Prices are applied by Brévane's rules below.
    const system = `Tu es l'assistant administratif de Brévane Froid & Cuisine. Un technicien frigoriste dicte son compte rendu
d'intervention en français parlé (argot de métier possible). Tu extrais UNIQUEMENT ce qui est dit, sans inventer.
Réponds en JSON strict avec les clés :
- "resume": compte rendu propre en 1-2 phrases, français, pour le client.
- "duree_sur_site_min": durée passée sur place en minutes (entier). Si non dite, estime d'après le travail décrit (30 à 90).
- "resultat": "resolu" | "piece_a_commander" | "devis_a_faire" | "non_resolu" ("devis_a_faire" dès qu'un devis est demandé ;
  "piece_a_commander" seulement si une pièce manque pour finir la réparation d'aujourd'hui).
- "pieces_posees": pièces effectivement REMPLACÉES/POSÉES aujourd'hui, [{"ref": <ref EXACTE de la liste>, "quantite": n}]. Choisis la ref
  la plus proche dans la liste fournie. N'inclus PAS une pièce à commander ou manquante.
- "devis": null, SAUF si le technicien dit qu'il faut un devis, une grosse réparation ou remplacer l'appareil. Alors
  {"objet": un parmi ${JSON.stringify(OBJETS)} ("Réparation lourde" si on change une pièce majeure comme un compresseur ou un groupe ;
   "Remplacement ..." seulement si l'APPAREIL ENTIER est à remplacer), "remplacement_equipement": true seulement si l'appareil entier est remplacé, "pieces": [{"ref","quantite"}] (pièces à fournir, refs de la liste),
   "main_oeuvre_heures": nombre d'heures estimé}.`;
    const user = `Intervention : ${job.type_label} chez ${job.client_nom} (${job.ville ?? ""}).
Équipement : ${job.equipement ? `${job.equipement.type} ${job.equipement.marque} ${job.equipement.modele}` : "non précisé"}.
${job.piece_attendue ? `Pièce attendue pour ce retour : ${job.piece_attendue} (${job.piece_attendue_ref}).` : ""}
Pièces possibles (ref | libellé) :
${cands.map((c) => `${c.ref} | ${c.libelle}`).join("\n")}

Dictée du technicien :
"""${transcript}"""`;
    const x = await chatJSON<Extraction>(system, user);

    // 4. Invoice from the 2026 rate card + contract terms.
    const toPieces = (arr: { ref: string; quantite: number }[] = []): Piece[] =>
      arr.filter((p) => byRef.has(p.ref)).map((p) => {
        const c = byRef.get(p.ref)!;
        return { ref: c.ref, libelle: c.libelle, quantite: Math.max(1, Math.round(p.quantite || 1)), prix_vente_ht: Number(c.prix_vente_ht) };
      });
    const fac = facture({ site: job.agence, formule: job.contrat?.formule ?? null, type: job.type,
      minutes: Number(x.duree_sur_site_min) || 60, pieces: toPieces(x.pieces_posees) });

    // Manufacturer warranty (data/documents/garanties_fabricants.md): flag parts to claim within 60 days.
    const W: Record<string, number> = { Polarys: 24, "Glacéo": 24, Vulcane: 24, Frigonord: 12, Thermaline: 12, Inoxa: 12, Kalda: 12 };
    const CONSO = /^(FLUID|FILTR|JOINT|SONDE|THERM|CONTA|CONDO)-/;
    const mes = job.equipement?.mise_en_service ? new Date(job.equipement.mise_en_service) : null;
    const mois = mes ? (Date.now() - mes.getTime()) / (30.44 * 864e5) : null;
    const garanties = (marque && mois != null && mois <= (W[marque] ?? 0))
      ? fac.lignes.filter((l) => l.ref && !CONSO.test(l.ref)) : [];
    if (garanties.length) fac.regle += ` · ⚠ Sous garantie ${marque} : avoir à réclamer sous 60 jours (${garanties.map((l) => l.ref).join(", ")})`;

    // 5. Quote: catalogue parts + labour, or, for a full replacement, the median of Brévane's own accepted quotes for that object.
    let devis = null;
    if (x.devis) {
      const g = grille(job.agence);
      const lignes: Ligne[] = toPieces(x.devis.pieces).map((p) => ({ libelle: p.libelle, ref: p.ref, quantite: p.quantite, prix_unitaire_ht: p.prix_vente_ht, total_ht: 0 }));
      let base = "";
      if (x.devis.remplacement_equipement) {
        const [h] = await q<{ med: number; n: number }>(
          `select percentile_cont(0.5) within group (order by montant_ht) as med, count(*)::int as n
           from devis_hist where objet = $1 and statut = 'accepte'`, [x.devis.objet]).catch(() => [{ med: 0, n: 0 }]);
        if (h?.med) {
          lignes.push({ libelle: `${x.devis.objet} — fourniture et pose (prix médian de ${h.n} devis acceptés)`, ref: null, quantite: 1, prix_unitaire_ht: Math.round(Number(h.med)), total_ht: 0 });
          base = " · Équipement : médiane des devis Brévane acceptés";
        }
      }
      const h = heuresFacturees((Number(x.devis.main_oeuvre_heures) || 1) * 60);
      lignes.push({ libelle: `Main d'œuvre (${h} h)`, ref: null, quantite: h, prix_unitaire_ht: g.horaire, total_ht: 0 });
      devis = { objet: x.devis.objet, ...totaux(lignes, `Tarif 2026 ${g.zone}${base}`) };
    }

    return json({ transcript, resume: x.resume, resultat: x.resultat, duree_sur_site_min: x.duree_sur_site_min, facture: fac, devis, garantie: garanties.map((l) => l.ref),
      contexte: { client: job.client_nom, contrat: job.contrat, equipement: job.equipement } });
  } catch (e) { return fail(e); }
}
