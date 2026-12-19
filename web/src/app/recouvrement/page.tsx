import { comptesEchus, echuSansCompte, relancesFaites } from "@/lib/recouvrement";
import { actions } from "@/lib/actions";
import Impayes from "./Impayes";
import "./impayes.css";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/recouvrement">) {
  const sp = await searchParams;
  const [comptes, orphelines, relances, acts] = await Promise.all([comptesEchus(), echuSansCompte(), relancesFaites(), actions("impayes:")]);
  const site = sp.site === "Gennevilliers" ? "IDF" : sp.site === "Vénissieux" ? "LYO" : "ALL";
  const ref = typeof sp.ref === "string" && comptes.some((a) => a.c === sp.ref) ? sp.ref : null;
  return <Impayes comptes={comptes} orphelines={orphelines} relances={relances} acts={acts} site0={site} ref0={ref} />;
}
