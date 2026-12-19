import { clientsDus, kpis, enseignes } from "@/lib/recouvrement";
import { eur, int } from "@/lib/fmt";
import { Kpi, Card } from "@/components/ui";
import RelanceRow from "./RelanceRow";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/recouvrement">) {
  const sp = await searchParams;
  const site = sp.site === "Gennevilliers" || sp.site === "Vénissieux" ? sp.site : undefined;
  const [k, rows, ens] = await Promise.all([kpis(), clientsDus(site), enseignes()]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Trésorerie : récupérer l&apos;argent déjà gagné</h1>
        <p className="text-slate-600 mt-1 max-w-3xl">Factures Sage (Paris) et EBP (Lyon) réunies. Chaque client est classé par montant × ancienneté.
          L&apos;IA rédige la relance à partir des vraies factures. Un clic l&apos;enregistre et incrémente le compteur de relances.</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Créances échues" value={eur(k.echu)} sub={`${int(k.nb_echues)} factures · ${int(k.nb_clients)} clients`} tone="bad" />
        <Kpi label="Échues depuis + de 90 jours" value={eur(k.echu90)} tone="bad" />
        <Kpi label="Factures échues jamais relancées" value={int(k.jamais_relancees)} sub="Une seule personne au recouvrement pour 2 sites" />
        <Kpi label="Relances faites dans Brévane OS" value={int(k.relances_app)} sub={`${eur(k.relances_montant)} relancés`} tone="good" />
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        <div className="md:col-span-2">
          <Card title="Clients à relancer en priorité" right={
            <div className="flex gap-1 text-sm">
              {[["Tous", undefined], ["Paris", "Gennevilliers"], ["Lyon", "Vénissieux"]].map(([l, v]) => (
                <Link key={l} href={v ? `/recouvrement?site=${v}` : "/recouvrement"}
                  className={`rounded-md px-2.5 py-1 border ${site === v ? "bg-slate-900 text-white border-slate-900" : "border-slate-200 hover:bg-slate-50"}`}>{l}</Link>))}
            </div>}>
            <div className="overflow-x-auto -mx-4">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr><th className="px-4 py-2">Client</th><th className="px-2">Site</th><th className="px-2 text-right">Échu TTC</th>
                    <th className="px-2 text-right">Retard max</th><th className="px-2 text-right">Relances</th><th className="px-4"></th></tr>
                </thead>
                <tbody>{rows.map((r) => <RelanceRow key={r.client_ref} r={r} />)}</tbody>
              </table>
            </div>
          </Card>
        </div>
        <Card title="Grands comptes (enseignes)">
          <p className="text-xs text-slate-500 mb-3">Les chaînes ont un compte par restaurant, dans les deux CRM. Ici, elles sont regroupées.</p>
          <ul className="space-y-2 text-sm">
            {ens.map((e) => (
              <li key={e.enseigne} className="flex justify-between gap-2">
                <span>{e.enseigne} <span className="text-slate-400">· {e.nb_clients} sites, {e.nb} fact.</span></span>
                <span className="num font-medium">{eur(e.du_ttc)}</span>
              </li>))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
