"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FactureTerrain, FacturesTerrain } from "@/lib/factures-terrain";
import { eur, int } from "@/lib/fmt";

type Site = "ALL" | "Gennevilliers" | "Vénissieux";
const SITES: [Site, string][] = [["ALL", "Consolidé"], ["Gennevilliers", "Paris"], ["Vénissieux", "Lyon"]];
const AGENCE: Record<string, string> = { Gennevilliers: "Paris", "Vénissieux": "Lyon" };
const TYPE: Record<string, string> = { depannage: "Dépannage", revisite: "Retour", preventive: "Préventive", controle_etancheite: "Contrôle d’étanchéité",
  installation: "Installation", visite_devis: "Visite avant devis" };
const POLL_MS = 3000, NEW_MS = 120000;
const line = ".5px solid rgba(24,24,27,.1)";
const H2 = ({ children }: { children: React.ReactNode }) => <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{children}</h2>;
const auj = () => new Date().toLocaleDateString("fr-FR", { timeZone: "Europe/Paris" });
const pl = (n: number, s: string, p = s + "s") => `${int(n)} ${n > 1 ? p : s}`;
const depuis = (ms: number) => (ms < 5000 ? "à l’instant" : ms < 60000 ? `il y a ${Math.round(ms / 1000)} s` : `il y a ${Math.round(ms / 60000)} min`);

export default function Factures({ initial }: { initial: FacturesTerrain }) {
  const [data, setData] = useState(initial);
  const [site, setSite] = useState<Site>("ALL");
  const [sel, setSel] = useState<string | null>(initial.items[0]?.numero ?? null);
  const [fresh, setFresh] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<{ f: FactureTerrain; n: number } | null>(null);
  const [ok, setOk] = useState<number | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const known = useRef(new Set(initial.items.map((f) => f.numero)));

  // Poll the API every 3 s while the tab is visible; refresh at once when it becomes visible again.
  useEffect(() => {
    let stop = false, busy = false, t: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (busy) return;
      clearTimeout(t);
      if (!document.hidden) {
        busy = true;
        try {
          const r = await fetch("/api/factures-terrain", { cache: "no-store" });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error || r.statusText);
          if (!stop) {
            const nouvelles = (j as FacturesTerrain).items.filter((f) => !known.current.has(f.numero));
            nouvelles.forEach((f) => known.current.add(f.numero));
            if (nouvelles.length) {
              const at = Date.now();
              setFresh((m) => ({ ...m, ...Object.fromEntries(nouvelles.map((f) => [f.numero, at])) }));
              setToast({ f: nouvelles[0], n: nouvelles.length });
              setSel((s) => s ?? nouvelles[0].numero);
            }
            setData(j); setOk(Date.now()); setErr("");
          }
        } catch (e) { if (!stop) setErr(e instanceof Error ? e.message : String(e)); }
        finally { busy = false; }
      }
      if (!stop) t = setTimeout(tick, POLL_MS);
    };
    setOk(Date.now());
    t = setTimeout(tick, POLL_MS);
    const vis = () => { if (!document.hidden) tick(); };
    document.addEventListener("visibilitychange", vis);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    setNow(Date.now());
    return () => { stop = true; clearTimeout(t); clearInterval(clock); document.removeEventListener("visibilitychange", vis); };
  }, []);

  const items = site === "ALL" ? data.items : data.items.filter((f) => f.site === site);
  const today = auj(), duJour = items.filter((f) => f.jour === today);
  const ttcJour = duJour.reduce((s, f) => s + f.total_ttc, 0), htTout = items.reduce((s, f) => s + f.total_ht, 0);
  const last = items[0];
  const cur = items.find((f) => f.numero === sel) ?? items[0];
  const isNew = (n: string) => now != null && fresh[n] != null && now - fresh[n] < NEW_MS;
  const open = (n: string) => { setSel(n); setFresh(({ [n]: _, ...m }) => m); if (toast?.f.numero === n) setToast(null); };
  const showToast = toast && now != null && fresh[toast.f.numero] != null && now - fresh[toast.f.numero] < 15000;
  const label = SITES.find(([k]) => k === site)![1];

  const kpi: [string, string, string][] = [
    ["Validées aujourd’hui", int(duJour.length), `${eur(ttcJour, 2)} TTC`],
    ["Reçues depuis l’appli", int(items.length), `${eur(htTout, 2)} HT`],
    ["Dernière reçue", last ? last.heure.slice(0, 5) : "—", last ? `${last.jour === today ? "aujourd’hui" : last.jour} · ${last.technicien}` : "aucune pour l’instant"],
  ];

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Finance" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          <Link className="th-tab" href="/">Tableau de bord</Link>
          <Link className="th-tab" href="/recouvrement">Impayés</Link>
          <span className="th-tab on" role="tab" aria-selected="true">Factures du terrain
            <span className="th-cnt n" style={{ background: "#E4ECE2", color: "#3E5A3A" }}>{int(duJour.length)}</span></span>
        </div>
        <div role="group" aria-label="Périmètre" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2", marginBottom: 5 }}>
          {SITES.map(([key, l]) => <button key={key} className={`th-seg${site === key ? " on" : ""}`} aria-pressed={site === key} onClick={() => setSite(key)}>{l}</button>)}
        </div>
      </div>

      <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
        <section className="th-sec" style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 28, boxSizing: "border-box" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 680 }}>
            <span style={{ fontSize: 12.5, color: err ? "#A8401F" : "#71706B" }} aria-live="polite">
              <i className={`fx-live${err ? " off" : ""}`} aria-hidden="true" />
              {err ? "Connexion perdue, nouvel essai dans 3 s" : "En direct"} · {label} · vérifié {ok != null && now != null ? depuis(Math.max(0, now - ok)) : "à l’instant"}
            </span>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.35 }}>
              {duJour.length ? `${pl(duJour.length, "facture validée", "factures validées")} sur le téléphone aujourd’hui, ${eur(ttcJour, 2)} TTC.`
                : "Aucune facture validée sur le téléphone aujourd’hui pour l’instant."}
            </h1>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>Quand un technicien touche « Valider la facture » dans l’appli, elle arrive ici en quelques secondes, sans ressaisie par l’ADV. Les prix viennent de la grille 2026 et du contrat du client.</p>
          </div>

          {showToast && toast && <div className="fx-toast" role="status">
            <span style={{ flex: "1 1 240px" }}><strong style={{ fontWeight: 500 }}>{toast.n > 1 ? `${toast.n} nouvelles factures reçues` : "Nouvelle facture reçue"}</strong>
              {" "}· {toast.f.client_nom ?? toast.f.client_ref ?? "client inconnu"} · {toast.f.technicien} · {eur(toast.f.total_ttc, 2)} TTC</span>
            <button className="th-btn p" onClick={() => open(toast.f.numero)}>Ouvrir</button>
            <button className="th-btn" onClick={() => setToast(null)}>Masquer</button>
          </div>}

          <div style={{ display: "flex", flexWrap: "wrap", rowGap: 18 }}>
            {kpi.map(([l, v, s]) => (
              <div key={l} style={{ flex: "1 1 140px", padding: "0 20px 0 0", marginRight: 20, borderRight: line, display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: 12, color: "#71706B" }}>{l}</span><span className="n" style={{ fontSize: 21, fontWeight: 500 }}>{v}</span>
                <span style={{ fontSize: 11.5, color: "#A3A29C" }}>{s}</span></div>))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <H2>Factures reçues</H2>
            {items.length === 0 ? <p style={{ margin: 0, fontSize: 13, color: "#71706B", lineHeight: 1.55 }}>
              Aucune facture pour l’instant sur ce périmètre. Dictez une intervention dans l’appli technicien puis touchez « Valider la facture » : elle apparaîtra ici.</p>
              : <div className="fx-scroll"><table className="th-t">
                <thead><tr><th>Reçue</th><th>Client</th><th>Technicien</th><th>Agence</th><th style={{ textAlign: "right" }}>Montant TTC</th></tr></thead>
                <tbody>{items.map((f) => (
                  <tr key={f.numero} className={`fx-row${cur?.numero === f.numero ? " on" : ""}${isNew(f.numero) ? " new" : ""}`} tabIndex={0}
                    aria-selected={cur?.numero === f.numero} onClick={() => open(f.numero)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(f.numero); } }}>
                    <td className="n" style={{ whiteSpace: "nowrap" }}>{f.jour === today ? f.heure.slice(0, 5) : `${f.jour.slice(0, 5)} ${f.heure.slice(0, 5)}`}</td>
                    <td><span style={{ fontWeight: 500 }}>{f.client_nom ?? f.client_ref ?? "—"}</span>{isNew(f.numero) && <span className="fx-new">Nouvelle</span>}
                      <div className="n" style={{ fontSize: 11, color: "#A3A29C", lineHeight: 1.4 }}>{f.numero}</div></td>
                    <td>{f.technicien}</td>
                    <td>{f.site ? AGENCE[f.site] ?? f.site : "—"}</td>
                    <td className="n" style={{ textAlign: "right", whiteSpace: "nowrap" }}>{eur(f.total_ttc, 2)}</td>
                  </tr>))}</tbody>
              </table></div>}
            <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>app_factures · clients · salaries · planif · {pl(data.total, "facture")} en base</span>
          </div>
        </section>

        <aside aria-label="Détail de la facture" className="th-oct" style={{ flex: "1 1 320px", padding: "28px 26px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box", background: "#FAFAF8" }}>
          {!cur ? <p style={{ margin: 0, fontSize: 13, color: "#71706B", lineHeight: 1.55 }}>Sélectionnez une facture pour voir ses lignes et la dictée du technicien.</p> : <>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span className="n" style={{ fontSize: 12, color: "#71706B" }}>{cur.numero}</span>
              <span style={{ fontSize: 17, fontWeight: 500, letterSpacing: "-0.01em" }}>{cur.client_nom ?? cur.client_ref ?? "Client inconnu"}</span>
              <span style={{ fontSize: 12.5, color: "#71706B", lineHeight: 1.5 }}>
                Validée le {cur.jour} à {cur.heure} par {cur.technicien}{cur.ville ? ` · ${cur.ville}` : ""}
                {cur.type || cur.planif_id ? <><br />{[cur.type ? TYPE[cur.type] ?? cur.type : null, cur.planif_id].filter(Boolean).join(" · ")}</> : null}
              </span>
            </div>
            {cur.payload?.lignes?.length ? <table className="fx-lignes"><tbody>
              {cur.payload.lignes.map((l, i) => (
                <tr key={i}><td>{l.libelle}<div className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{l.quantite} × {eur(l.prix_unitaire_ht, 2)}</div></td>
                  <td className="n">{eur(l.total_ht, 2)}</td></tr>))}
            </tbody></table> : <span style={{ fontSize: 12.5, color: "#71706B" }}>Aucune ligne détaillée.</span>}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div className="fx-tot"><span>Total HT</span><span className="n">{eur(cur.total_ht, 2)}</span></div>
              <div className="fx-tot"><span>TVA 20 %</span><span className="n">{eur(cur.payload?.tva ?? cur.total_ttc - cur.total_ht, 2)}</span></div>
              <div className="fx-tot g"><span>Total TTC</span><span className="n">{eur(cur.total_ttc, 2)}</span></div>
            </div>
            {cur.payload?.regle && <span style={{ fontSize: 12, color: "#71706B", lineHeight: 1.5 }}>{cur.payload.regle}</span>}
            {cur.transcript && <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><H2>Dictée du technicien</H2><p className="fx-dictee">« {cur.transcript} »</p></div>}
            {cur.client_ref && <Link className="th-btn p" style={{ alignSelf: "flex-start" }} href={`/fiche?ref=${encodeURIComponent(cur.client_ref)}`}>Ouvrir la fiche client</Link>}
          </>}
        </aside>
      </div>
    </>
  );
}
