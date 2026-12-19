import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (!b?.devis?.lignes) return json({ error: "devis manquant" }, 400);
    // Devis d'un technicien : le client vient de l'intervention. Devis d'un commercial : il est fourni directement.
    const [p] = b.planif_id
      ? await q<{ client_ref: string }>(`select client_ref from planif where planif_id = $1`, [b.planif_id])
      : [{ client_ref: b.client_ref as string }];
    if (!b.planif_id && !b.client_ref) return json({ error: "client manquant" }, 400);
    const [{ n }] = await q<{ n: string }>(`select nextval('app_devis_seq') as n`);
    const devis_id = `APP-D-${String(n).padStart(6, "0")}`;
    await q(`insert into app_devis(devis_id, planif_id, technicien, client_ref, transcript, objet, total_ht, payload)
      values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [devis_id, b.planif_id ?? null, b.technicien ?? b.commercial ?? null, p?.client_ref ?? null, b.transcript ?? null, b.devis.objet ?? null, b.devis.total_ht, JSON.stringify(b.devis)]);
    return json({ devis_id });
  } catch (e) { return fail(e); }
}
export async function GET(req: Request) {
  try {
    // ?auteur=E012 : seulement les devis de ce technicien ou commercial.
    const auteur = new URL(req.url).searchParams.get("auteur");
    return json(await q(`select d.*, c.nom as client_nom from app_devis d left join clients c using (client_ref)
      where $1::text is null or d.technicien = $1 order by created_at desc limit 50`, [auteur]));
  } catch (e) { return fail(e); }
}
