import { getClientsListe, VUE_KEYS, type VueKey, type SiteKey } from "@/lib/clients-liste";
import { actions } from "@/lib/actions";
import Clients from "./Clients";
import "./clients.css";

export const dynamic = "force-dynamic";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function Page({ searchParams }: PageProps<"/clients">) {
  const sp = await searchParams;
  const v = one(sp.vue), s = one(sp.site);
  const vue: VueKey = (VUE_KEYS as string[]).includes(v) ? (v as VueKey) : "propositions";
  // The « Lyon » view carries its own agency: the Consolidé / Paris / Lyon selector does not apply to it.
  const site: SiteKey = vue !== "lyon" && (s === "IDF" || s === "LYO") ? s : "ALL";
  const page = Math.max(1, parseInt(one(sp.page), 10) || 1);

  const [data, journal] = await Promise.all([getClientsListe({ vue, site, page, q: one(sp.q) }), actions("clients:")]);
  // Journal entries are keyed "clients:<proposition|renouvellement>:<client_ref>".
  const valides = { proposition: 0, renouvellement: 0 };
  for (const k of Object.keys(journal)) {
    if (k.startsWith("clients:proposition:")) valides.proposition++;
    else if (k.startsWith("clients:renouvellement:")) valides.renouvellement++;
  }
  const refs = new Set(data.rows.map((r) => r.client_ref));
  const surPage = Object.fromEntries(Object.entries(journal).filter(([k]) => refs.has(k.split(":")[2] ?? "")));

  return <Clients key={`${data.vue}|${data.site}|${data.page}|${data.q}`} data={data} journal={surPage} valides={valides} />;
}
