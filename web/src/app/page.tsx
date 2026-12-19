import { getFinance, fuites } from "@/lib/finance";
import { kitPlan, COUT_REVISITE } from "@/lib/kit";
import { q } from "@/lib/db";
import Finance from "./Finance";

export const dynamic = "force-dynamic";

const PLAFOND_KIT = 10000; // investment ceiling set by the court-appointed administrator

export default async function Home() {
  const [fin, leaks, kit, [app]] = await Promise.all([getFinance(), fuites(), kitPlan(PLAFOND_KIT),
    q<{ f: number; d: number; ht: number }>(`select (select count(*) from app_factures)::int as f, (select count(*) from app_devis)::int as d,
      (select coalesce(sum(total_ht),0) from app_factures)::float + (select coalesce(sum(total_ht),0) from app_devis)::float as ht`)]);
  return <Finance fin={fin} leaks={leaks} app={app}
    kit={{ spent: kit.spent, evitees: kit.evitees, total: kit.total, nbRefs: kit.nbRefs, vans: kit.vans, plafond: PLAFOND_KIT, gain: kit.evitees * COUT_REVISITE }} />;
}
