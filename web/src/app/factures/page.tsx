import { facturesTerrain } from "@/lib/factures-terrain";
import Factures from "./Factures";
import "./factures.css";

export const dynamic = "force-dynamic";

// Finance › Factures du terrain: invoices validated on the technician's phone, polled live.
export default async function Page() {
  return <Factures initial={await facturesTerrain()} />;
}
