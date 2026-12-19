import Link from "next/link";
import { kpis } from "@/lib/recouvrement";
import { kitPlan } from "@/lib/kit";
import { q } from "@/lib/db";
import { eur, int } from "@/lib/fmt";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [k, kit, [t]] = await Promise.all([kpis(), kitPlan(10000),
    q<{ f: number; d: number; ht: number }>(`select (select count(*) from app_factures)::int as f, (select count(*) from app_devis)::int as d,
      (select coalesce(sum(total_ht),0) from app_factures)::float + (select coalesce(sum(total_ht),0) from app_devis)::float as ht`)]);
  const tiles = [
    { href: "/recouvrement", t: "1 · Trésorerie d'abord", big: eur(k.echu), s: `de créances échues, dont ${eur(k.echu90)} depuis + de 90 jours. Relances rédigées par l'IA en 1 clic.` },
    { href: "/technicien", t: "2 · Le technicien dicte, Brévane facture", big: `${int(t.f)} factures · ${int(t.d)} devis`, s: `émis depuis l'app (${eur(t.ht)} HT). Voix → Voxtral → tarifs et contrats 2026 → facture J+0.` },
    { href: "/kit", t: "3 · La bonne pièce dans le camion", big: `${int(kit.evitees)} retours évités / an`, s: `pour ${eur(kit.spent)} de pièces, sous le plafond de 10 k€ de l'administratrice.` },
  ];
  return (
    <div className="space-y-8">
      <section className="rounded-2xl bg-[#0f2a44] text-white p-6 md:p-8">
        <p className="text-sky-200 text-sm">Brévane Froid & Cuisine · procédure de sauvegarde depuis le 14/10/2026 · 0 embauche, 0 licenciement</p>
        <h1 className="mt-2 text-3xl md:text-4xl font-semibold tracking-tight max-w-3xl">Arrêter de perdre l&apos;argent déjà gagné, avec les 150 personnes déjà là.</h1>
        <p className="mt-3 text-slate-200 max-w-3xl">Brévane OS relie Paris (Sellsy, Sage, app) et Lyon (EBP, papier) dans une seule base, et donne à chaque rôle
          un outil d&apos;une seule action : la DAF relance, le technicien dicte, la logistique recharge les camions.</p>
      </section>
      <div className="grid md:grid-cols-3 gap-4">
        {tiles.map((x) => (
          <Link key={x.href} href={x.href} className="rounded-xl border border-slate-200 bg-white p-5 hover:border-slate-400 transition">
            <div className="text-sm font-medium text-slate-500">{x.t}</div>
            <div className="mt-2 text-2xl font-semibold num">{x.big}</div>
            <p className="mt-1 text-sm text-slate-600">{x.s}</p>
            <div className="mt-3 text-sm text-sky-700">Ouvrir →</div>
          </Link>))}
      </div>
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Ce que disent les données (diagnostic sur 24 mois, <code className="text-xs">analysis/leaks.py</code>)</h2>
        <ul className="mt-3 grid md:grid-cols-2 gap-x-8 gap-y-2 text-sm text-slate-700">
          <li>• <b>Lyon ne facture pas 27 %</b> de ses interventions facturables (Paris : 2,7 %). La PDG : « je suis sûre qu&apos;on facture tout ».</li>
          <li>• Avec l&apos;app, Paris facture à <b>J+1</b>. Avec le papier, Lyon facture à <b>J+15</b>, et la règle des 6 semaines efface le reste.</li>
          <li>• Les devis envoyés en 2 jours sont acceptés à <b>42 %</b>, contre 24 % au-delà de 20 jours. Médiane actuelle : 6 jours.</li>
          <li>• <b>23 %</b> des dépannages finissent en « pièce à commander ». Le kit camion date de 2019.</li>
          <li>• 223 contrats à reconduction expresse ont expiré faute de proposition : <b>306 k€/an</b> de récurrent perdu.</li>
          <li>• Le directeur de Lyon : « deux fois moins de retours chez le client qu&apos;à Paris ». Les données : 21 % des deux côtés.</li>
        </ul>
      </section>
    </div>
  );
}
