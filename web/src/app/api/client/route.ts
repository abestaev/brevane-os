import { json, fail, options } from "@/lib/http";
import { ficheClient } from "@/lib/client";

export const OPTIONS = options;
export async function GET(req: Request) {
  try {
    const ref = new URL(req.url).searchParams.get("ref") ?? "";
    const fiche = await ficheClient(ref);
    return fiche ? json(fiche) : json({ error: "Client introuvable" }, 404);
  } catch (e) { return fail(e); }
}
