import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
/** Portefeuille d'un commercial. vue=prospects : clients sans contrat actif avec 3 pannes ou plus sur 12 mois. */
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const commercial = u.searchParams.get("commercial") ?? "";
    const rech = (u.searchParams.get("q") ?? "").trim();
    const vue = u.searchParams.get("vue") === "tous" ? "tous" : "prospects";
    if (!commercial) return json({ error: "commercial manquant" }, 400);
    const rows = await q(`
      select c.client_ref, c.nom, c.ville, c.segment, coalesce(p.pannes_12m, 0)::int as pannes_12m, k.formule as contrat,
        (select count(*)::int from equipements e where e.client_ref = c.client_ref) as nb_equipements
      from client_commercial cc
      join clients c on c.client_ref = cc.client_ref
      left join client_pannes p on p.client_ref = c.client_ref
      left join lateral (select formule from contrats x where x.client_ref = c.client_ref and x.statut = 'actif'
                         order by date_debut desc limit 1) k on true
      where cc.commercial = $1
        and ($2 = '' or c.nom ilike '%' || $2 || '%' or c.ville ilike '%' || $2 || '%')
        and ($3 = 'tous' or (k.formule is null and coalesce(p.pannes_12m, 0) >= 3))
      order by case when $3 = 'tous' and $2 = '' then 0 else -coalesce(p.pannes_12m, 0) end, c.nom
      limit 40`, [commercial, rech, vue]);
    return json(rows);
  } catch (e) { return fail(e); }
}
