import { getSuivi } from "@/lib/suivi-devis";
import SuiviDevis from "./SuiviDevis";

export const dynamic = "force-dynamic";
export const metadata = { title: "Suivi des devis · Brévane OS" };

export default async function Page() {
  return <SuiviDevis data={await getSuivi()} />;
}
