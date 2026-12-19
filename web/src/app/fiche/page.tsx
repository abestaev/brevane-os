import Link from "next/link";
import { ficheTabs, getFiche, nice } from "@/lib/fiche";
import Fiche from "./Fiche";
import "./fiche.css";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: PageProps<"/fiche">) {
  const sp = await searchParams;
  const demande = (Array.isArray(sp.ref) ? sp.ref[0] : sp.ref)?.trim() || undefined;
  const ouvertes = await ficheTabs();
  // Without ?ref=, open the most exposed account (largest overdue balance).
  const ref = demande ?? ouvertes[0]?.client_ref;
  const f = ref ? await getFiche(ref) : null;
  const onglets = f && !ouvertes.some((t) => t.client_ref === f.ref) ? [{ client_ref: f.ref, nom: nice(f.nom), pourquoi: "Fiche ouverte depuis une autre planche" }, ...ouvertes] : ouvertes;

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <nav aria-label="Fiches ouvertes" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {onglets.map((t) => (
            <Link key={t.client_ref} className={`th-tab fc-tab${f && t.client_ref === f.ref ? " on" : ""}`} aria-current={f && t.client_ref === f.ref ? "page" : undefined}
              href={`/fiche?ref=${encodeURIComponent(t.client_ref)}`} title={t.pourquoi}>{t.nom}</Link>))}
        </nav>
      </div>
      {f ? <Fiche key={f.ref} f={f} /> : (
        <div className="th-paper" style={{ display: "flex", flexDirection: "column", gap: 12, padding: "36px 28px" }}>
          <span className="n" style={{ fontSize: 12, color: "#686762" }}>{ref ?? "Aucune référence"}</span>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.3 }}>Client introuvable</h1>
          <p style={{ margin: 0, lineHeight: 1.55, color: "#3F3E3A", maxWidth: 560 }}>Aucun compte ne porte cette référence dans les fichiers clients de Paris (Sellsy) et de Lyon (EBP).</p>
          <Link className="th-btn p" href="/clients" style={{ alignSelf: "flex-start" }}>Retour aux clients</Link>
        </div>)}
    </>
  );
}
