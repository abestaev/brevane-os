import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";
import { transcribe, chatJSON } from "@/lib/mistral";
import { grille } from "@/lib/tarifs";
import { ficheClient, trouverClient } from "@/lib/client";
import { CONTRATS, REMISE_MAX, chiffrer, lignesContrat, type FormuleContrat, type LigneDevis } from "@/lib/commerce";

export const OPTIONS = options;
export const maxDuration = 60;

// Objets de devis « matériel » présents dans l'historique Brévane (data/commerce/devis.csv).
const OBJETS = [
  "Remplacement équipement", "Remplacement vitrine réfrigérée", "Remplacement armoire réfrigérée",
  "Remplacement chambre froide positive", "Remplacement chambre froide négative", "Remplacement groupe de condensation",
  "Remplacement saladette / table réfrigérée", "Remplacement cellule de refroidissement",
  "Extension / ajout matériel", "Installation chambre froide / cuisine complète", "Réparation lourde",
];

type Extraction = {
  client_cite: string | null;
  resume: string;
  type: "contrat" | "materiel" | "inconnu";
  formule: FormuleContrat | null;
  nb_equipements: number | null;
  remise_pct: number | null;
  objet: string | null;
  quantite: number | null;
};

/** Dictée ou texte du commercial -> devis chiffré selon les règles Brévane. */
export async function POST(req: Request) {
  try {
    const fd = await req.formData();
    const clientRef = String(fd.get("client_ref") ?? "");
    const commercial = String(fd.get("commercial") ?? "") || null;
    // Client connu (devis lancé depuis sa fiche) ou à reconnaître dans la dictée (devis lancé depuis l'accueil).
    let fiche = clientRef ? await ficheClient(clientRef) : null;
    if (clientRef && !fiche) return json({ error: "Client introuvable" }, 404);

    const audio = fd.get("audio");
    let transcript = String(fd.get("text") ?? "").trim();
    if (audio && typeof audio !== "string" && audio.size > 0) {
      transcript = await transcribe(audio, (audio as File).name || "note.m4a");
    }
    if (!transcript) return json({ error: "Rien n'a été entendu. Réessayez en parlant plus près du téléphone." }, 400);

    const parc = (fiche?.equipements ?? []).map((e) => `${e.type} ${e.marque} ${e.modele}${e.annee ? ` (${e.annee})` : ""}`);
    const system = `Tu es l'assistant de l'administration des ventes de Brévane Froid & Cuisine (froid commercial et cuisine professionnelle).
Un commercial terrain dicte, en français parlé, le devis qu'il veut préparer pour un client. Tu extrais UNIQUEMENT ce qui est dit, sans inventer.
Réponds en JSON strict avec les clés :
- "client_cite": le nom du client tel que le commercial le dit, ville ou arrondissement compris (ex. "Pausa Café Paris 18e"),
  ou null s'il ne nomme aucun client.
- "resume": une phrase claire décrivant le devis, pour le client.
- "type": "contrat" si le devis porte sur un contrat de maintenance ; "materiel" s'il porte sur du matériel, un remplacement, un ajout,
  une installation ou une grosse réparation ; "inconnu" si on ne peut pas savoir.
- "formule": "Essentiel" | "Confort" | "Premium" si type = "contrat" (null si la formule n'est pas dite).
- "nb_equipements": nombre d'équipements à couvrir par le contrat s'il est dit, sinon null.
- "remise_pct": remise en pourcentage annoncée par le commercial (nombre), sinon 0.
- "objet": si type = "materiel", un parmi ${JSON.stringify(OBJETS)}. Choisis le "Remplacement ..." qui correspond à l'appareil cité ;
  "Remplacement équipement" si l'appareil n'a pas d'entrée dédiée ; "Extension / ajout matériel" pour du matériel en plus ;
  "Installation chambre froide / cuisine complète" pour une installation complète ; "Réparation lourde" pour une grosse réparation.
- "quantite": nombre d'appareils concernés (1 par défaut).`;
    const contexte = fiche
      ? `Client : ${fiche.client.nom} (${fiche.client.segment ?? "segment inconnu"}, ${fiche.client.ville ?? ""}).
Contrat actuel : ${fiche.contrat ? `${fiche.contrat.formule} (${fiche.contrat.statut})` : "aucun"}.
Parc connu (${parc.length} équipement(s)) : ${parc.slice(0, 15).join(" ; ") || "aucun"}.`
      : "Client : à identifier d'après la demande.";
    const user = `${contexte}

Demande du commercial :
"""${transcript}"""`;
    const x = await chatJSON<Extraction>(system, user);

    // Client non fourni : on le reconnaît dans la dictée. S'il n'est pas net, le commercial choisit parmi les plus proches.
    if (!fiche) {
      const cite = (x.client_cite ?? "").trim();
      const r = cite ? await trouverClient(cite, commercial, transcript) : { client: null, candidats: [] };
      fiche = r.client ? await ficheClient(r.client.client_ref) : null;
      if (!fiche) {
        return json({ transcript, client_a_choisir: true, client_cite: cite || null,
          candidats: r.candidats.map(({ client_ref, nom, ville }) => ({ client_ref, nom, ville })) });
      }
    }

    let lignes: LigneDevis[] = [];
    let objet = "";
    let regle = "";
    let remise = 0;
    let formule: FormuleContrat | null = null;

    if (x.type === "contrat") {
      formule = x.formule && x.formule in CONTRATS ? x.formule : null;
      if (!formule) return json({ error: "Précisez la formule du contrat : Essentiel, Confort ou Premium." }, 400);
      const nb = Number(x.nb_equipements) > 0 ? Number(x.nb_equipements) : Math.max(1, fiche.equipements.length);
      lignes = lignesContrat(formule, nb);
      objet = "Contrat de maintenance";
      remise = Math.min(REMISE_MAX, Math.max(0, Number(x.remise_pct) || 0));
      regle = `Conditions contrats 2026 · ${formule} : ${CONTRATS[formule].couverture}`
        + (Number(x.nb_equipements) > 0 ? "" : ` · ${nb} équipement(s) : parc connu du client`)
        + (Number(x.remise_pct) > REMISE_MAX ? ` · Remise ramenée à ${REMISE_MAX} % (maximum autorisé)` : "");
    } else if (x.type === "materiel" && x.objet && OBJETS.includes(x.objet)) {
      objet = x.objet;
      const g = grille(fiche.client.site);
      // Prix : médiane des devis Brévane acceptés pour cet objet, dans l'agence du client si l'historique suffit.
      const med = (agence: string | null) => q<{ med: number | null; n: number }>(
        `select percentile_cont(0.5) within group (order by montant_ht) as med, count(*)::int as n
         from devis_hist where objet = $1 and statut = 'accepte' and ($2::text is null or agence = $2)`, [objet, agence]);
      let [h] = await med(fiche.client.site);
      let perimetre: string = g.zone;
      if (!h?.med || h.n < 5) { [h] = await med(null); perimetre = "toutes agences"; }
      if (!h?.med) return json({ error: `Pas d'historique de prix pour « ${objet} ». Ce devis doit être chiffré par l'ADV.` }, 400);
      const qte = Math.max(1, Math.round(Number(x.quantite) || 1));
      lignes = [{ libelle: `${objet} — fourniture et pose`, ref: null, quantite: qte, prix_unitaire_ht: Math.round(Number(h.med)), total_ht: 0 }];
      regle = `Prix indicatif : médiane de ${h.n} devis acceptés (${perimetre}) pour cet objet · à affiner par l'ADV avant envoi au client`;
    } else {
      return json({ error: "Je n'ai pas compris quel devis préparer. Dites par exemple « contrat Confort » ou « remplacement de la vitrine »." }, 400);
    }

    const c = chiffrer(lignes, remise);
    return json({
      transcript, resume: x.resume,
      devis: { objet, type: x.type, formule, remise_max: formule ? REMISE_MAX : 0, regle, ...c },
      client: { client_ref: fiche.client.client_ref, nom: fiche.client.nom, ville: fiche.client.ville },
      client_detecte: !clientRef,
      contexte: { client: fiche.client.nom, contrat: fiche.contrat, nb_equipements: fiche.equipements.length },
    });
  } catch (e) { return fail(e); }
}
