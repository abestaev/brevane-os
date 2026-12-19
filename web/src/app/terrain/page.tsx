import { q } from "@/lib/db";
import { eur, int } from "@/lib/fmt";
import { Kpi, Card } from "@/components/ui";
import AutoRefresh from "./AutoRefresh";

export const dynamic = "force-dynamic";

type Doc = { id: string; created_at: string; technicien: string; client_nom: string | null; total_ht: number; transcript: string | null;
  objet?: string | null; payload: { regle?: string; lignes?: { libelle: string; quantite: number; total_ht: number }[] } };

export default async function Page() {
  const [fs, ds, [plan]] = await Promise.all([
    q<Doc>(`select f.numero as id, f.created_at::text, f.technicien, c.nom as client_nom, f.total_ht::float, f.transcript, f.payload
      from app_factures f left join clients c using (client_ref) order by f.created_at desc limit 30`),
    q<Doc>(`select d.devis_id as id, d.created_at::text, d.technicien, c.nom as client_nom, d.total_ht::float, d.transcript, d.objet, d.payload
      from app_devis d left join clients c using (client_ref) order by d.created_at desc limit 30`),
    q<Record<string, number>>(`select count(*)::int as jobs, count(*) filter (where priorite='P1')::int as p1,
      count(*) filter (where statut='en_attente_piece')::int as attente, count(distinct technicien)::int as techs from planif`),
  ]);
  const tot = (xs: Doc[]) => xs.reduce((s, x) => s + Number(x.total_ht), 0);
  const Feed = ({ items, kind }: { items: Doc[]; kind: "facture" | "devis" }) => (
    items.length === 0 ? <p className="text-sm text-slate-500">Aucun{kind === "facture" ? "e facture" : " devis"} pour l&apos;instant. Dictez une intervention dans l&apos;app technicien.</p> :
    <ul className="divide-y divide-slate-100">{items.map((x) => (
      <li key={x.id} className="py-3">
        <div className="flex justify-between gap-2"><span className="font-medium">{x.client_nom ?? "—"}{x.objet ? ` · ${x.objet}` : ""}</span>
          <span className="num font-semibold">{eur(x.total_ht, 2)} HT</span></div>
        <div className="text-xs text-slate-500">{x.id} · {x.technicien} · {new Date(x.created_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</div>
        {x.payload?.lignes?.length ? <div className="text-xs text-slate-600 mt-1">{x.payload.lignes.map((l) => `${l.quantite}× ${l.libelle}`).join(" · ")}</div> : null}
        {x.payload?.regle && <div className="text-xs text-slate-500 mt-0.5">{x.payload.regle}</div>}
        {x.transcript && <details className="mt-1 text-xs"><summary className="cursor-pointer text-slate-500">Dictée du technicien</summary>
          <p className="mt-1 italic text-slate-600">« {x.transcript} »</p></details>}
      </li>))}</ul>
  );
  return (
    <div className="space-y-6">
      <AutoRefresh />
      <div>
        <h1 className="text-2xl font-semibold">Terrain en direct</h1>
        <p className="text-slate-600 mt-1 max-w-3xl">Ce que les techniciens dictent dans l&apos;app arrive ici en quelques secondes : facture prête le jour même
          (contre 15 jours avec le papier à Lyon) et devis envoyé sans passer par l&apos;ADV. Mise à jour automatique toutes les 10 s.</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Semaine du 1er au 5 déc." value={`${int(plan.jobs)} interventions`} sub={`${plan.techs} techniciens · ${plan.p1} urgences P1 · ${plan.attente} en attente de pièce`} />
        <Kpi label="Factures émises depuis l'app" value={int(fs.length)} sub={eur(tot(fs), 2) + " HT"} tone="good" />
        <Kpi label="Devis émis depuis l'app" value={int(ds.length)} sub={eur(tot(ds), 2) + " HT"} tone="good" />
        <Kpi label="Délai de facturation" value="J+0" sub="Lyon papier aujourd'hui : 15 jours (médiane réelle)" />
      </div>
      <div className="grid md:grid-cols-2 gap-6">
        <Card title="Factures du terrain"><Feed items={fs} kind="facture" /></Card>
        <Card title="Devis du terrain"><Feed items={ds} kind="devis" /></Card>
      </div>
    </div>
  );
}
