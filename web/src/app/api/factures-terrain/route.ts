import { facturesTerrain } from "@/lib/factures-terrain";
import { json, fail, options } from "@/lib/http";

export const dynamic = "force-dynamic";
export const OPTIONS = options;

/** Polled every few seconds by /factures: the latest invoices validated in the field app. */
export async function GET() {
  try { return json(await facturesTerrain()); } catch (e) { return fail(e); }
}
