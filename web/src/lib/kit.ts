import { q } from "./db";

export type KitLine = { site: string; ref: string; libelle: string; famille: string; marque: string; manques_12m: number;
  prix_achat_ht: number; nb_vans: number; dans_kit_2019: boolean; cout: number; ratio: number };

// Hypotheses, stated on the page: a return visit costs ~1.71 h of technician time (IDF average trajet + on-site of real
// "revisite" jobs) at a loaded €29.3/h (salary bands), plus ~€15 of vehicle cost.
export const H_REVISITE = 1.71;
export const COUT_REVISITE = Math.round(H_REVISITE * 29.3 + 15);

export async function kitPlan(budget: number) {
  // Unit = one part in one van, for the technicians who actually lacked it in the last 12 months.
  const units = await q<{ site: string; matricule: string; ref: string; libelle: string; manques_12m: number; prix_achat_ht: number; dans_kit_2019: boolean }>(`
    select k.site, k.matricule, k.ref, coalesce(c.libelle, k.ref) as libelle, k.manques_12m, c.prix_achat_ht::float,
      exists(select 1 from stock_vehicules v where v.ref = k.ref) as dans_kit_2019
    from kit_tech k join catalogue c on c.ref = k.ref where c.prix_achat_ht > 0`);
  const total = units.reduce((s, u) => s + u.manques_12m, 0);
  const in2019 = units.filter((u) => u.dans_kit_2019).reduce((s, u) => s + u.manques_12m, 0);
  const sorted = [...units].sort((a, b) => b.manques_12m / b.prix_achat_ht - a.manques_12m / a.prix_achat_ht);
  const picked: typeof units = []; let spent = 0;
  for (const u of sorted) if (spent + u.prix_achat_ht <= budget) { picked.push(u); spent += u.prix_achat_ht; }
  const byRef = new Map<string, KitLine>();
  for (const u of picked) {
    const k = u.site + u.ref;
    const l = byRef.get(k) ?? { site: u.site, ref: u.ref, libelle: u.libelle, famille: "", marque: "", manques_12m: 0,
      prix_achat_ht: u.prix_achat_ht, nb_vans: 0, dans_kit_2019: u.dans_kit_2019, cout: 0, ratio: 0 };
    l.manques_12m += u.manques_12m; l.nb_vans += 1; l.cout += u.prix_achat_ht; byRef.set(k, l);
  }
  const chosen = [...byRef.values()].sort((a, b) => b.manques_12m - a.manques_12m);
  const evitees = picked.reduce((s, u) => s + u.manques_12m, 0);
  const vans = new Set(picked.map((u) => u.matricule)).size;
  return { chosen, spent, evitees, total, in2019, nbRefs: chosen.length, vans };
}

export async function camionsIncomplets() {
  return q<{ technicien: string; prenom: string; nom: string; site: string; refs_manquantes: number; refs_kit: number }>(`
    select v.technicien, s.prenom, s.nom, s.site, count(*) filter (where v.quantite < v.quantite_cible_kit)::int as refs_manquantes,
      count(*)::int as refs_kit
    from stock_vehicules v left join salaries s on s.matricule = v.technicien
    group by 1,2,3,4 order by refs_manquantes desc limit 12`);
}
