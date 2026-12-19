import { kitPlan, camionsIncomplets, COUT_REVISITE, H_REVISITE } from "@/lib/kit";
import { eur, int } from "@/lib/fmt";
import { Kpi, Card } from "@/components/ui";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/kit">) {
  const sp = await searchParams;
  const budget = Math.min(50000, Math.max(1000, Number(sp.budget) || 10000));
  const [p, vans] = await Promise.all([kitPlan(budget), camionsIncomplets()]);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Kit camion 2027 : la bonne pièce dans le bon camion</h1>
        <p className="text-slate-600 mt-1 max-w-3xl">Le kit date de 2019. Sur les 12 derniers mois, chaque intervention qui a fini en « pièce à commander »
          a été analysée (comptes rendus app Paris + bons papier Lyon). Chaque camion reçoit les pièces dont SON technicien a manqué. Le kit maximise les retours évités par euro,
          sous le plafond d&apos;investissement fixé par l&apos;administratrice judiciaire.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">Budget :</span>
        {[5000, 10000, 20000].map((b) => (
          <Link key={b} href={`/kit?budget=${b}`} className={`rounded-md px-3 py-1 border ${b === budget ? "bg-slate-900 text-white border-slate-900" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
            {eur(b)}{b === 10000 ? " (plafond sans accord)" : ""}</Link>))}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Kpi label="Pièces manquantes sur 12 mois" value={int(p.total)} sub={`dont seulement ${Math.round((100 * p.in2019) / Math.max(1, p.total))} % figurent au kit 2019`} tone="bad" />
        <Kpi label="Investissement du kit proposé" value={eur(p.spent)} sub={`${p.chosen.length} références réparties dans ${p.vans} camions`} />
        <Kpi label="Retours chez le client évités / an" value={int(p.evitees)} sub={`${Math.round((100 * p.evitees) / Math.max(1, p.total))} % des manques`} tone="good" />
        <Kpi label="Gain annuel estimé" value={eur(p.evitees * COUT_REVISITE)} sub={`+ ${int(Math.round(p.evitees * H_REVISITE))} h de technicien libérées`} tone="good" />
      </div>
      <div className="grid md:grid-cols-3 gap-6">
        <div className="md:col-span-2">
          <Card title="Références à ajouter au kit">
            <div className="overflow-x-auto -mx-4">
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500"><tr>
                  <th className="px-4 py-2">Pièce</th><th className="px-2">Agence</th><th className="px-2 text-right">Manques / an</th>
                  <th className="px-2 text-right">Prix achat</th><th className="px-2 text-right">Nb camions</th><th className="px-4 text-right">Coût</th></tr></thead>
                <tbody>{p.chosen.map((l) => (
                  <tr key={l.site + l.ref} className="border-t border-slate-100">
                    <td className="px-4 py-2"><div className="font-medium">{l.libelle}</div><div className="text-xs text-slate-400">{l.ref}{l.dans_kit_2019 ? " · déjà au kit 2019" : " · absente du kit 2019"}</div></td>
                    <td className="px-2">{l.site === "Vénissieux" ? "Lyon" : "Paris"}</td>
                    <td className="px-2 text-right num font-medium">{l.manques_12m}</td>
                    <td className="px-2 text-right num">{eur(l.prix_achat_ht, 2)}</td>
                    <td className="px-2 text-right num">{l.nb_vans}</td>
                    <td className="px-4 text-right num">{eur(l.cout)}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          </Card>
        </div>
        <Card title="Camions incomplets (inventaire nov. 2026)">
          <p className="text-xs text-slate-500 mb-3">Références du kit 2019 en dessous de la quantité cible.</p>
          <ul className="space-y-1.5 text-sm">{vans.map((v) => (
            <li key={v.technicien} className="flex justify-between"><span>{v.prenom ?? v.technicien} {v.nom ?? ""} <span className="text-slate-400">· {v.site === "Vénissieux" ? "Lyon" : "Paris"}</span></span>
              <span className="num">{v.refs_manquantes}/{v.refs_kit}</span></li>))}</ul>
        </Card>
      </div>
      <p className="text-xs text-slate-500">Hypothèses : un retour coûte {H_REVISITE} h de technicien (moyenne réelle trajet + sur site des retours Paris) à 29,3 €/h chargé
        (bandes de salaires) + 15 € de véhicule = {COUT_REVISITE} €, et le déplacement d&apos;un retour n&apos;est jamais refacturé (conditions 2026).
        Une pièce présente au camion évite le retour.</p>
    </div>
  );
}
