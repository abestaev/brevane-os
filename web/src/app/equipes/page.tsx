import { getEquipes } from "@/lib/equipes";
import Equipes from "./Equipes";

export const dynamic = "force-dynamic";
export const metadata = { title: "Équipes · Brévane OS" };

export default async function Page() {
  return <Equipes data={await getEquipes()} />;
}
