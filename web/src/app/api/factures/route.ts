import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (!b?.facture?.lignes) return json({ error: "facture manquante" }, 400);
    const [p] = await q<{ client_ref: string }>(`select client_ref from planif where planif_id = $1`, [b.planif_id]);
    const [{ n }] = await q<{ n: string }>(`select nextval('app_factures_seq') as n`);
    const numero = `APP-F-${String(n).padStart(6, "0")}`;
    await q(`insert into app_factures(numero, planif_id, technicien, client_ref, transcript, total_ht, total_ttc, payload)
      values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [numero, b.planif_id, b.technicien, p?.client_ref ?? null, b.transcript ?? null, b.facture.total_ht, b.facture.total_ttc, JSON.stringify(b.facture)]);
    return json({ numero });
  } catch (e) { return fail(e); }
}
export async function GET() {
  try {
    return json(await q(`select f.*, c.nom as client_nom from app_factures f left join clients c using (client_ref)
      order by created_at desc limit 50`));
  } catch (e) { return fail(e); }
}
