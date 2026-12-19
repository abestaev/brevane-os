// Brévane pricing rules, transcribed from data/documents/grille_tarifaire_2026.md
// and conditions_contrats_2026.md. Prices are computed here, never by the LLM.

export type Formule = "Essentiel" | "Confort" | "Premium" | null;
export type Ligne = { libelle: string; ref: string | null; quantite: number; prix_unitaire_ht: number; total_ht: number };
export type Doc = { lignes: Ligne[]; total_ht: number; tva: number; total_ttc: number; regle: string };

const GRILLE = {
  "Gennevilliers": { deplacement: 79, horaire: 92, etancheite: 145, zone: "Île-de-France" },
  "Vénissieux": { deplacement: 69, horaire: 86, etancheite: 135, zone: "Lyon" },
} as const;
export const grille = (site: string) => GRILLE[site === "Vénissieux" ? "Vénissieux" : "Gennevilliers"];

/** Labour billed per half-hour started, one-hour minimum. */
export const heuresFacturees = (minutes: number) => Math.max(1, Math.ceil(Math.max(0, minutes) / 30) / 2);

const r2 = (n: number) => Math.round(n * 100) / 100;
export function totaux(lignes: Ligne[], regle: string): Doc {
  const ls = lignes.map((l) => ({ ...l, total_ht: r2(l.quantite * l.prix_unitaire_ht) }));
  const ht = r2(ls.reduce((s, l) => s + l.total_ht, 0));
  return { lignes: ls, total_ht: ht, tva: r2(ht * 0.2), total_ttc: r2(ht * 1.2), regle };
}

export type Piece = { ref: string; libelle: string; quantite: number; prix_vente_ht: number };

export function facture(opts: {
  site: string; formule: Formule; type: string; minutes: number; pieces: Piece[];
}): Doc {
  const g = grille(opts.site);
  const f = opts.formule;
  const lignes: Ligne[] = [];
  const parts: string[] = [];
  const add = (libelle: string, ref: string | null, quantite: number, pu: number) =>
    lignes.push({ libelle, ref, quantite, prix_unitaire_ht: pu, total_ht: 0 });

  if (opts.type === "preventive") {
    parts.push(`Visite préventive incluse dans le contrat ${f ?? ""}`.trim());
  } else if (opts.type === "controle_etancheite") {
    if (f) parts.push(`Contrôle d'étanchéité inclus (contrat ${f})`);
    else { add("Contrôle d'étanchéité réglementaire (forfait)", null, 1, g.etancheite); parts.push(`Hors contrat : forfait ${g.zone}`); }
  } else {
    const revisite = opts.type === "revisite";
    // Travel: never re-billed on a return visit; included for every contract.
    if (!f && !revisite) add(`Déplacement (forfait ${g.zone})`, null, 1, g.deplacement);
    // Labour: billed out of contract and for Essentiel (not on a return visit under contract).
    const moFacturee = !f || (f === "Essentiel" && !revisite);
    if (moFacturee) add(`Main d'œuvre (${heuresFacturees(opts.minutes)} h)`, null, heuresFacturees(opts.minutes), g.horaire);
    for (const p of opts.pieces) add(p.libelle, p.ref, p.quantite, f === "Premium" ? 0 : p.prix_vente_ht);
    if (!f) parts.push(`Hors contrat : tarif 2026 ${g.zone}${revisite ? ", retour sans déplacement" : ""}`);
    else if (f === "Essentiel") parts.push(`Contrat Essentiel : déplacement inclus${revisite ? ", main d'œuvre du retour incluse" : ""}, pièces facturées`);
    else if (f === "Confort") parts.push("Contrat Confort : déplacement et main d'œuvre inclus, pièces facturées");
    else parts.push("Contrat Premium : tout inclus (déplacement, main d'œuvre, pièces)");
  }
  return totaux(lignes, parts.join(" · "));
}
