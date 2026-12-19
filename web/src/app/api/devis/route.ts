import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (!b?.devis?.lignes) return json({ error: "devis manquant" }, 400);
    const [p] = await q<{ client_ref: string }>(`select client_ref from planif where planif_id = $1`, [b.planif_id]);
    const [{ n }] = await q<{ n: string }>(`select nextval('app_devis_seq') as n`);
    const devis_id = `APP-D-${String(n).padStart(6, "0")}`;
    await q(`insert into app_devis(devis_id, planif_id, technicien, client_ref, transcript, objet, total_ht, payload)
      values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [devis_id, b.planif_id, b.technicien, p?.client_ref ?? null, b.transcript ?? null, b.devis.objet ?? null, b.devis.total_ht, JSON.stringify(b.devis)]);
    return json({ devis_id });
  } catch (e) { return fail(e); }
}
export async function GET() {
  try {
    return json(await q(`select d.*, c.nom as client_nom from app_devis d left join clients c using (client_ref)
      order by created_at desc limit 50`));
  } catch (e) { return fail(e); }
}
