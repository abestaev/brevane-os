import { q } from "@/lib/db";
import { tournee } from "@/lib/jobs";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
export async function GET(req: Request) {
  try {
    const u = new URL(req.url);
    const tech = u.searchParams.get("tech"); const date = u.searchParams.get("date");
    if (!tech || !date) return json({ error: "tech et date requis" }, 400);
    const [t] = await q(`select matricule, prenom, nom, site from salaries where matricule = $1`, [tech]);
    return json({ technicien: t ?? null, date, jobs: await tournee(tech, date) });
  } catch (e) { return fail(e); }
}
