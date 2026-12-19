import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
/** Commerciaux ayant un portefeuille, avec le nombre de clients et de prospects (sans contrat actif, 3 pannes ou plus sur 12 mois). */
export async function GET() {
  try {
    const rows = await q(`
      select s.matricule, s.prenom, s.nom, s.site, s.poste, count(*)::int as nb_clients,
        count(*) filter (where coalesce(p.pannes_12m, 0) >= 3 and not exists (
          select 1 from contrats k where k.client_ref = cc.client_ref and k.statut = 'actif'))::int as nb_prospects
      from client_commercial cc
      join salaries s on s.matricule = cc.commercial
      left join client_pannes p on p.client_ref = cc.client_ref
      group by 1,2,3,4,5 order by s.site, s.prenom`);
    return json(rows);
  } catch (e) { return fail(e); }
}
