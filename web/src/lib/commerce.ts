// Règles de prix de l'app commerciale, transcrites de data/documents/conditions_contrats_2026.md.
// Les prix sont calculés ici, jamais par le LLM.
import type { Ligne } from "./tarifs";

export const CONTRATS = {
  Essentiel: { base: 480, parEquipement: 60, couverture: "1 visite préventive par an, déplacement de dépannage inclus, intervention sous 48 h ouvrées" },
  Confort: { base: 890, parEquipement: 110, couverture: "2 visites préventives par an, déplacement et main-d'œuvre de dépannage inclus, intervention sous 24 h ouvrées" },
  Premium: { base: 1450, parEquipement: 190, couverture: "2 visites préventives par an, déplacement, main-d'œuvre et pièces inclus, intervention sous 4 h (P1), portail client" },
} as const;
export type FormuleContrat = keyof typeof CONTRATS;

/** « Les commerciaux peuvent accorder jusqu'à 10 % de remise » sur les prix catalogue des contrats. */
export const REMISE_MAX = 10;

export type LigneDevis = Ligne & { remisable?: boolean; remise?: boolean; fixe?: boolean };
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Recalcule les totaux ; la ligne de remise suit les lignes « remisables ». */
export function chiffrer(lignes: LigneDevis[], remisePct: number) {
  const pct = Math.min(REMISE_MAX, Math.max(0, Math.round(remisePct || 0)));
  const ls = lignes.filter((l) => !l.remise).map((l) => ({ ...l, total_ht: r2(l.quantite * l.prix_unitaire_ht) }));
  const base = ls.filter((l) => l.remisable).reduce((s, l) => s + l.total_ht, 0);
  if (pct > 0 && base > 0) {
    const m = -r2((base * pct) / 100);
    ls.push({ libelle: `Remise commerciale ${pct} %`, ref: null, quantite: 1, prix_unitaire_ht: m, total_ht: m, remise: true });
  }
  const ht = r2(ls.reduce((s, l) => s + l.total_ht, 0));
  return { lignes: ls, remise_pct: pct, total_ht: ht, tva: r2(ht * 0.2), total_ttc: r2(ht * 1.2) };
}

export function lignesContrat(formule: FormuleContrat, nbEquipements: number): LigneDevis[] {
  const c = CONTRATS[formule];
  const n = Math.max(1, Math.round(nbEquipements || 1));
  return [
    { libelle: `Contrat ${formule} — forfait annuel`, ref: null, quantite: 1, prix_unitaire_ht: c.base, total_ht: 0, remisable: true, fixe: true },
    { libelle: `Équipement couvert (${formule})`, ref: null, quantite: n, prix_unitaire_ht: c.parEquipement, total_ht: 0, remisable: true },
  ];
}

// Objets de devis « matériel » présents dans l'historique Brévane (data/commerce/devis.csv).
export const OBJETS_MATERIEL = [
  "Remplacement équipement", "Remplacement vitrine réfrigérée", "Remplacement armoire réfrigérée",
  "Remplacement chambre froide positive", "Remplacement chambre froide négative", "Remplacement groupe de condensation",
  "Remplacement saladette / table réfrigérée", "Remplacement cellule de refroidissement",
  "Extension / ajout matériel", "Installation chambre froide / cuisine complète", "Réparation lourde",
];
