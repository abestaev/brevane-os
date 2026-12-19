import { getTerrain } from "@/lib/terrain";
import Terrain, { type Tab } from "./Terrain";
import "./terrain.css";

export const dynamic = "force-dynamic";

const TABS: Tab[] = ["dec", "val", "rt", "plan", "ind", "live"];

// /terrain?tab=live opens straight on the live feed of what technicians dictate in the field app.
export default async function Page({ searchParams }: PageProps<"/terrain">) {
  const sp = await searchParams;
  const t = typeof sp.tab === "string" ? (sp.tab as Tab) : "dec";
  return <Terrain data={await getTerrain()} initialTab={TABS.includes(t) ? t : "dec"} />;
}
