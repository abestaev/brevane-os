import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
export async function GET() {
  try {
    const rows = await q(`select s.matricule, s.prenom, s.nom, s.site, count(*)::int as nb_jobs
      from planif p join salaries s on s.matricule = p.technicien
      group by 1,2,3,4 order by s.site, s.prenom`);
    return json(rows);
  } catch (e) { return fail(e); }
}
