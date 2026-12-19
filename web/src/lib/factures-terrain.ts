import { q } from "./db";
import type { Ligne } from "./tarifs";

/** An invoice a technician validated in the field app (table app_factures), with who, where and what. */
export type FactureTerrain = {
  numero: string; ts: string; jour: string; heure: string; planif_id: string | null;
  matricule: string | null; technicien: string; client_ref: string | null; client_nom: string | null; ville: string | null;
  site: string | null; type: string | null; total_ht: number; total_ttc: number; transcript: string | null;
  payload: { lignes?: Ligne[]; tva?: number; regle?: string } | null;
};
export type FacturesTerrain = { items: FactureTerrain[]; total: number; maj: string };

export async function facturesTerrain(limit = 100): Promise<FacturesTerrain> {
  const [items, [{ total }]] = await Promise.all([
    q<FactureTerrain>(`
      select f.numero, f.created_at as ts,
        to_char(f.created_at at time zone 'Europe/Paris', 'DD/MM/YYYY') as jour,
        to_char(f.created_at at time zone 'Europe/Paris', 'HH24:MI:SS') as heure,
        f.planif_id, f.technicien as matricule, coalesce(s.prenom || ' ' || s.nom, f.technicien, '—') as technicien,
        f.client_ref, c.nom as client_nom, c.ville, coalesce(c.site, p.agence) as site, p.type,
        f.total_ht::float as total_ht, f.total_ttc::float as total_ttc, f.transcript, f.payload
      from app_factures f
        left join clients c using (client_ref)
        left join salaries s on s.matricule = f.technicien
        left join planif p on p.planif_id = f.planif_id
      order by f.created_at desc limit $1`, [limit]),
    q<{ total: number }>(`select count(*)::int as total from app_factures`),
  ]);
  return { items, total, maj: new Date().toISOString() };
}
