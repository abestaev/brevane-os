"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Fiche as F, Kind } from "@/lib/fiche";

const COULEUR: Record<Kind, string> = { Devis: "#6E9BC3", Facture: "#D4862F", "Règlement": "#3D6E96", Relance: "#C8A76B", Intervention: "#8FA98B", Terrain: "#B39DC2", Note: "#18181B" };
const FILTRES: [Kind, string][] = [["Devis", "Devis"], ["Facture", "Factures"], ["Règlement", "Règlements"], ["Relance", "Relances"], ["Intervention", "Interventions"], ["Terrain", "Appli terrain"], ["Note", "Notes"]];
const line = ".5px solid rgba(24,24,27,.08)";
const H2 = ({ children }: { children: React.ReactNode }) => <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{children}</h2>;

/** Account sheet: indicators, suggested next step, filterable timeline with persisted notes, contact, contract, open quotes, overdue invoices. */
export default function Fiche({ f }: { f: F }) {
  const router = useRouter();
  const [filtre, setFiltre] = useState<Kind | "Tout">("Tout");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Shared journal (app_actions): notes and the « fait » mark are real rows, reread by the server after each write.
  async function journal(cle: string, etat: string | null, texte?: string) {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle, etat, note: texte }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      router.refresh();
      return true;
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return false; }
    finally { setBusy(false); }
  }
  async function ajouter(e: React.FormEvent) {
    e.preventDefault();
    const t = note.trim();
    if (!t) return;
    if (await journal(`fiche:note:${f.ref}:${Date.now()}`, "note", t)) { setNote(""); setFiltre("Tout"); }
  }

  const dispo = FILTRES.filter(([k]) => f.ev.some((e) => e.k === k));
  const actif = filtre !== "Tout" && !dispo.some(([k]) => k === filtre) ? "Tout" : filtre;
  const ev = f.ev.filter((e) => actif === "Tout" || e.k === actif);

  return (
    <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
      <section className="fc-sec">
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span className="n" style={{ fontSize: 12, color: "#686762" }}>{f.ref} · {f.agence}</span>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.3 }}>{f.nom}</h1>
          <span style={{ color: "#3F3E3A" }}>{f.segment}{f.ville ? ` · ${f.ville}` : ""} · {f.commercial ? `suivi par ${f.commercial}` : "sans commercial attitré"}</span>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", rowGap: 14 }}>
          {f.kpi.map((k) => (
            <div key={k.l} style={{ flex: "1 1 130px", paddingRight: 16, marginRight: 16, borderRight: ".5px solid rgba(24,24,27,.1)", display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 12, color: "#686762" }}>{k.l}</span><span className="n" style={{ fontSize: 20, fontWeight: 500, color: k.c }}>{k.v}</span><span style={{ fontSize: 12, color: "#686762" }}>{k.s}</span></div>))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "16px 18px", borderRadius: 12, background: "#F6F5F1" }}>
          <span style={{ fontSize: 15, fontWeight: 500, lineHeight: 1.4 }}>{f.nx.t}</span>
          <p style={{ margin: 0, lineHeight: 1.55, color: "#3F3E3A" }}>{f.nx.s}</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button className={`th-btn${f.fait ? "" : " p"}`} disabled={busy} aria-pressed={!!f.fait} onClick={() => journal(`fiche:fait:${f.ref}`, f.fait ? null : "fait")}>{f.fait ? `Fait le ${f.fait} · annuler` : "Marquer comme fait"}</button>
            <Link className="th-btn" href={f.nx.href}>{f.nx.hl}</Link>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: 14, fontWeight: 500 }}>Historique du compte</h2>
            <div role="group" aria-label="Filtrer l’historique" style={{ display: "flex", flexWrap: "wrap", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2" }}>
              {([["Tout", "Tout"], ...dispo] as [Kind | "Tout", string][]).map(([k, l]) => (
                <button key={k} className={`th-seg${actif === k ? " on" : ""}`} aria-pressed={actif === k} onClick={() => setFiltre(k)}>{l}</button>))}
            </div>
          </div>
          <form onSubmit={ajouter} style={{ display: "flex", gap: 8 }}>
            <input className="fc-inp" aria-label="Ajouter une note" placeholder="Noter un appel, une promesse, une visite…" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            <button className="th-btn p" type="submit" disabled={busy || !note.trim()} style={{ height: 34 }}>Ajouter</button>
          </form>
          {err && <span role="alert" style={{ fontSize: 12.5, color: "#A8401F" }}>Échec de l’enregistrement : {err}</span>}
          <div style={{ overflowY: "auto", maxHeight: 440, display: "flex", flexDirection: "column" }}>
            {ev.map((e) => (
              <div key={e.id} style={{ display: "flex", gap: 14, padding: "11px 0", borderBottom: ".5px solid rgba(24,24,27,.07)" }}>
                <span className="n" style={{ flex: "0 0 82px", fontSize: 12, color: "#686762", paddingTop: 1 }}>{e.d}</span>
                <span style={{ flex: "0 0 8px", height: 8, borderRadius: "50%", marginTop: 5, background: COULEUR[e.k] }} aria-hidden="true" />
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontWeight: 500, lineHeight: 1.4, overflowWrap: "anywhere" }}>{e.t}</span>
                  <span style={{ fontSize: 12.5, color: "#55544F", lineHeight: 1.5 }}>{e.s}{e.cle && <> · <button className="fc-x" disabled={busy} onClick={() => journal(e.cle!, null)}>Supprimer</button></>}</span>
                </span>
                <span className="n" style={{ whiteSpace: "nowrap" }}>{e.m}</span>
              </div>))}
            {!ev.length && <p style={{ margin: "16px 0", color: "#686762" }}>Rien à afficher pour ce filtre.</p>}
          </div>
          {f.evNote && <span style={{ fontSize: 12, color: "#686762" }}>{f.evNote}</span>}
        </div>
      </section>

      <aside aria-label="Informations du compte" className="th-oct fc-side">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><H2>Contact</H2>
          <dl className="fc-dl">{f.contact.map(([l, v, mono]) => (<div key={l} style={{ display: "contents" }}><dt>{l}</dt><dd className={mono ? "n" : undefined}>{v}</dd></div>))}</dl>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}><H2>Contrat</H2>
          {f.contrat ? <dl className="fc-dl">{f.contrat.map(([l, v]) => (<div key={l} style={{ display: "contents" }}><dt>{l}</dt><dd>{v}</dd></div>))}</dl>
            : <span style={{ color: "#686762" }}>Aucun contrat de maintenance.</span>}
          <span style={{ fontSize: 12, color: "#686762", lineHeight: 1.5 }}>{f.parc}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><H2>Devis en cours</H2><Link className="fc-a" href="/suivi-devis">Tous les devis</Link></div>
          {f.dq.map((d) => (
            <div key={d.sub} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 0", borderBottom: line }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ lineHeight: 1.4 }}>{d.o}</span><span className="n" style={{ fontSize: 11.5, color: "#686762" }}>{d.sub}</span></span>
              <span className="n" style={{ whiteSpace: "nowrap" }}>{d.m}</span></div>))}
          {!f.dq.length && <span style={{ color: "#686762", paddingTop: 4 }}>Aucun devis en attente.</span>}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between" }}><H2>Factures échues</H2><Link className="fc-a" href="/recouvrement">Tous les impayés</Link></div>
          {f.fx.map((x) => (
            <div key={x.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderBottom: line }}>
              <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span className="n" style={{ fontSize: 12 }}>{x.id}</span><span style={{ fontSize: 11.5, color: "#686762" }}>{x.sub}</span></span>
              <span className="n" style={{ whiteSpace: "nowrap" }}>{x.m}</span></div>))}
          {f.fxMore && <span style={{ fontSize: 12, color: "#686762", paddingTop: 6 }}>{f.fxMore}</span>}
        </div>
      </aside>
    </div>
  );
}
