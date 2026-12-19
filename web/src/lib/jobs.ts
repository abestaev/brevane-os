import { q } from "./db";

export const TYPE_LABEL: Record<string, string> = {
  depannage: "Dépannage", revisite: "Retour (pièce reçue)", preventive: "Visite préventive",
  controle_etancheite: "Contrôle d'étanchéité", installation: "Installation", visite_devis: "Visite avant devis",
};
export const STATUT_LABEL: Record<string, string> = {
  planifiee: "Prévue", en_cours: "En cours", en_attente_piece: "Attente pièce",
};

export type Job = {
  planif_id: string; date_prevue: string; creneau: string; agence: string; client_ref: string; client_nom: string;
  adresse: string | null; ville: string | null; lat: number | null; lon: number | null; type: string; type_label: string;
  priorite: string | null; statut: string; statut_label: string; piece_attendue: string | null; piece_attendue_ref: string | null;
  notes_dispatch: string | null; technicien: string;
  equipement: { id: string; type: string; marque: string; modele: string; mise_en_service: string | null; fluide: string | null } | null;
  contrat: { id: string; formule: "Essentiel" | "Confort" | "Premium" } | null;
};

// Contract that covers the job: the equipment's contract if active, else the client's active contract.
const SQL = `
select p.planif_id, p.date_prevue::text, p.creneau_prevu as creneau, p.agence, p.client_ref,
  coalesce(c.nom, p.client_nom) as client_nom, c.adresse, c.ville, c.lat, c.lon, p.type, p.priorite, p.statut,
  p.piece_attendue as piece_attendue_ref, cat.libelle as piece_attendue, p.notes_dispatch, p.technicien,
  e.equipement_id, e.type as eq_type, e.marque, e.modele, e.date_mise_en_service::text as mes, e.fluide,
  coalesce(ce.contrat_id, cc.contrat_id) as contrat_id, coalesce(ce.formule, cc.formule) as formule
from planif p
left join clients c on c.client_ref = p.client_ref
left join equipements e on e.equipement_id = p.equipement_id
left join catalogue cat on cat.ref = p.piece_attendue
left join contrats ce on ce.contrat_id = e.contrat_id and ce.statut = 'actif'
left join lateral (select contrat_id, formule from contrats x where x.client_ref = p.client_ref and x.statut = 'actif'
                   order by date_debut desc limit 1) cc on true
`;

type Row = Record<string, string | number | null>;
function shape(r: Row): Job {
  return {
    planif_id: r.planif_id as string, date_prevue: r.date_prevue as string, creneau: r.creneau as string,
    agence: r.agence as string, client_ref: r.client_ref as string, client_nom: r.client_nom as string,
    adresse: r.adresse as string | null, ville: r.ville as string | null,
    lat: r.lat == null ? null : Number(r.lat), lon: r.lon == null ? null : Number(r.lon),
    type: r.type as string, type_label: TYPE_LABEL[r.type as string] ?? (r.type as string),
    priorite: r.priorite as string | null, statut: r.statut as string,
    statut_label: STATUT_LABEL[r.statut as string] ?? (r.statut as string),
    piece_attendue: (r.piece_attendue ?? r.piece_attendue_ref) as string | null, piece_attendue_ref: r.piece_attendue_ref as string | null,
    notes_dispatch: r.notes_dispatch as string | null, technicien: r.technicien as string,
    equipement: r.equipement_id ? { id: r.equipement_id as string, type: r.eq_type as string, marque: r.marque as string,
      modele: r.modele as string, mise_en_service: r.mes as string | null, fluide: r.fluide as string | null } : null,
    contrat: r.contrat_id ? { id: r.contrat_id as string, formule: r.formule as "Essentiel" | "Confort" | "Premium" } : null,
  };
}

export async function tournee(tech: string, date: string) {
  const rows = await q<Row>(`${SQL} where p.technicien = $1 and p.date_prevue = $2 order by p.creneau_prevu,
    case p.priorite when 'P1' then 1 when 'P2' then 2 else 3 end`, [tech, date]);
  return rows.map(shape);
}

export async function job(planif_id: string) {
  const rows = await q<Row>(`${SQL} where p.planif_id = $1`, [planif_id]);
  return rows[0] ? shape(rows[0]) : null;
}
