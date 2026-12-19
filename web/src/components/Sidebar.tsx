"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

type Badges = { actions: number; impayes: number; terrain: number; clients?: number; devis?: number; factures?: number };

const Cnt = ({ n, bg, fg }: { n: number; bg: string; fg: string }) =>
  n > 0 ? <span className="th-cnt n" style={{ marginLeft: "auto", background: bg, color: fg }}>{n.toLocaleString("fr-FR")}</span> : null;

export function Sidebar({ badges }: { badges: Badges }) {
  const path = usePathname();
  const [mini, setMini] = useState(false);
  const on = (href: string) => (path === href ? " on" : "");
  const O = { bg: "#F4E3CF", fg: "#8A4B12" }, G = { bg: "#E4ECE2", fg: "#3E5A3A" }, B = { bg: "#E3ECF4", fg: "#2E4A63" };
  return (
    <aside className={`th-side${mini ? " mini" : ""}`}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: mini ? 0 : "2px 6px 0 10px", flexDirection: mini ? "column" : "row", gap: 8 }}>
        <Link href="/" style={{ display: "flex", alignItems: "center", gap: 9, textDecoration: "none", color: "inherit" }}>
          <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true">
            <defs><linearGradient id="th-k" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#6E9BC3" /><stop offset="1" stopColor="#D4862F" /></linearGradient></defs>
            <circle cx="11" cy="11" r="8.5" fill="none" stroke="url(#th-k)" strokeWidth="3" /><circle cx="11" cy="11" r="2.6" fill="#18181B" />
          </svg>
          {!mini && <strong style={{ fontSize: 14, fontWeight: 600, letterSpacing: "-0.01em" }}>Brévane OS</strong>}
        </Link>
        <button className="th-icobtn th-collapse" onClick={() => setMini(!mini)} aria-label={mini ? "Déplier la barre latérale" : "Replier la barre latérale"} aria-expanded={!mini}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M9 4v16" /></svg>
        </button>
      </div>
      <nav aria-label="Départements">
        <Link className={`th-nav${on("/")}`} href="/" title="Finance">
          <span className="th-ico" style={{ borderRadius: "50%", background: "conic-gradient(#6E9BC3,#D4862F,#6E9BC3)" }}><i style={{ width: 6, height: 6, borderRadius: "50%", background: "#18181B" }} /></span>
          {!mini && <>Finance<Cnt n={badges.actions} {...O} /></>}
        </Link>
        {!mini && <Link className={`th-nav sub${on("/recouvrement")}`} href="/recouvrement">Impayés<Cnt n={badges.impayes} {...O} /></Link>}
        {!mini && <Link className={`th-nav sub${on("/factures")}`} href="/factures">Factures du terrain<Cnt n={badges.factures ?? 0} {...G} /></Link>}
        <Link className={`th-nav${on("/clients")}`} href="/clients" title="Clients">
          <span className="th-ico" style={{ justifyContent: "flex-start" }}><i style={{ width: 10, height: 10, borderRadius: "50%", background: "#6E9BC3" }} /><i style={{ width: 10, height: 10, borderRadius: "50%", background: "#A9C4DB", marginLeft: -4 }} /></span>
          {!mini && <>Clients<Cnt n={badges.clients ?? 0} {...B} /></>}
        </Link>
        {!mini && <Link className={`th-nav sub${on("/suivi-devis")}`} href="/suivi-devis">Devis<Cnt n={badges.devis ?? 0} {...B} /></Link>}
        {!mini && <Link className={`th-nav sub${on("/fiche")}`} href="/fiche">Fiches ouvertes</Link>}
        <Link className={`th-nav${on("/terrain")}`} href="/terrain" title="Interventions">
          <span className="th-ico"><i style={{ width: 11, height: 11, borderRadius: 3, background: "#8FA98B" }} /></span>
          {!mini && <>Interventions<Cnt n={badges.terrain} {...G} /></>}
        </Link>
        {!mini && <Link className={`th-nav sub${on("/kit")}`} href="/kit">Kit camion</Link>}
        {!mini && <Link className={`th-nav sub${on("/carte")}`} href="/carte">Carte des interventions</Link>}
        <Link className={`th-nav${on("/equipes")}`} href="/equipes" title="Équipes">
          <span className="th-ico"><i style={{ width: 0, height: 0, borderLeft: "6px solid transparent", borderRight: "6px solid transparent", borderBottom: "11px solid #B39DC2" }} /></span>
          {!mini && <>Équipes</>}
        </Link>
        <Link className={`th-nav${on("/messages")}`} href="/messages" title="Messages">
          <span className="th-ico"><i style={{ width: 12, height: 8, borderRadius: 4, background: "#C8A76B" }} /></span>
          {!mini && <>Messages</>}
        </Link>
      </nav>
      {!mini && <div className="th-foot" style={{ marginTop: "auto", padding: "0 10px", fontSize: 11.5, color: "#A3A29C", lineHeight: 1.5 }}>
        Sage · EBP · Sellsy · appli terrain<br />données synthétiques au 01/12/2026<br />IA : Mistral Voxtral + Medium</div>}
    </aside>
  );
}

/** Every department page draws its own tab strip above the sheet; only the kit page still sits on a plain sheet. */
export function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (!path.startsWith("/kit")) return <>{children}</>;
  return <div className="th-paper" style={{ padding: "28px 32px", marginTop: 8 }}>{children}</div>;
}
