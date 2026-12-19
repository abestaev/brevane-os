"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Equipes as Eq, ScopeKey, Val } from "@/lib/equipes";
import { int } from "@/lib/fmt";

type Tab = "dec" | "val" | "rt" | "eff" | "dep";
const SITES: [ScopeKey, string][] = [["ALL", "Consolidé"], ["IDF", "Paris"], ["LYO", "Lyon"]];
const pct = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
const line = ".5px solid rgba(24,24,27,.1)";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const H2 = ({ children }: { children: React.ReactNode }) => <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{children}</h2>;

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || res.statusText);
  return j;
}

/** A rebalancing note: Mistral drafts it from the real rows, the human edits it, validating writes it to the shared journal. */
function ValCard({ v, ok, save }: { v: Val; ok: boolean; save: (cle: string, etat: string | null, note?: string) => Promise<void> }) {
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function draft() {
    setBusy(true); setErr("");
    try { const j = await post("/api/equipes", { id: v.id }); setMsg(j.message); setOpen(true); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function valider(etat: string | null) { setBusy(true); await save(v.cle, etat, etat ? msg : undefined); setBusy(false); if (etat) setOpen(false); }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 18, borderRadius: 12, boxShadow: "0 0 0 .5px rgba(24,24,27,.12)", opacity: ok ? 0.55 : 1 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}><span style={{ fontSize: 12, color: "#71706B", flex: "0 0 auto" }}>{v.kind}</span>
        <span style={{ flex: 1, fontWeight: 500 }}>{v.t}</span><span className="n" style={{ fontSize: 12, color: "#71706B" }}>{v.v}</span></div>
      <div style={{ padding: "12px 14px", borderRadius: 8, background: "#F6F5F1", fontSize: 13, lineHeight: 1.6, color: "#2B2A27", whiteSpace: "pre-line" }}>{v.body}</div>
      {open && !ok && <textarea className="th-draft" rows={9} value={msg} onChange={(e) => setMsg(e.target.value)} aria-label={`Brouillon : ${v.t}`} />}
      {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {ok ? <button className="th-btn" disabled={busy} onClick={() => valider(null)}>Validé · annuler</button>
          : open ? <>
            <button className="th-btn p" disabled={busy || !msg.trim()} onClick={() => valider("valide")}>{busy ? "Enregistrement…" : "Valider"}</button>
            <button className="th-btn" onClick={() => navigator.clipboard.writeText(msg)}>Copier le texte</button>
            <button className="th-btn" onClick={() => setOpen(false)}>Fermer</button>
          </> : <button className="th-btn p" disabled={busy} onClick={draft}>{busy ? "Rédaction par Mistral…" : "Rédiger la note"}</button>}
        <span style={{ fontSize: 12, color: "#71706B" }}>{ok ? "Validé, inscrit au journal. Aucun message n’a été envoyé."
          : open ? "Valider inscrit la note au journal ; aucun message n’est envoyé au planificateur." : "Note rédigée à partir du planning RH et des visites planifiées."}</span>
      </div>
    </div>
  );
}

export default function Equipes({ data }: { data: Eq }) {
  const router = useRouter();
  const [site, setSite] = useState<ScopeKey>("ALL");
  const [tab, setTab] = useState<Tab>("dec");
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const d = data.scopes[site], J = data.journal;
  const isData = tab === "eff" || tab === "dep";
  const go = (t: Tab) => { setTab(t); setSel(null); };

  async function save(cle: string, etat: string | null, note?: string) {
    setBusy(cle); setErr("");
    try { await post("/api/action", { cle, etat, note }); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(null); }
  }

  const nDec = d.dec.filter((x) => !J[x.cle]).length, nVal = d.val.filter((x) => !J[x.cle]).length, nAct = nDec + nVal;
  const nOn = d.rt.filter((r) => J[r.cle]).length;
  const nDone = Object.keys(J).filter((k) => k.startsWith("equipes:dec:") || k.startsWith("equipes:val:")).length;
  const cur = tab === "rt" ? d.rt.find((r) => r.id === sel) : undefined;
  const heads: Record<string, [string, string]> = {
    dec: ["À décider", nDec === 0 ? "Aucun sujet d’équipe en attente." : nDec === 1 ? "Un sujet d’équipe à trancher." : `${cap(int(nDec))} sujets d’équipe à trancher.`],
    val: ["À valider", d.val.length ? "Maud prépare la note au planificateur ; elle est inscrite au journal quand vous la validez."
      : "Rien à valider : aucun technicien ne cumule trois visites pendant que d’autres n’en ont pas."],
    rt: ["Confié aux agents", "Ce que Maud signalera seule, une fois que vous le lui confiez."],
  };
  const actTabs: [Tab, string, string, boolean][] = [["dec", "À décider", String(nDec), nDec > 0], ["val", "À valider", String(nVal), nVal > 0], ["rt", "Confié aux agents", `${nOn}/${d.rt.length}`, false]];
  const j = d.jour;
  const kpi: [string, string, string, string][] = [
    ["Salariés", int(d.salaries), d.salSub, "#18181B"],
    ["Techniciens", int(d.techs), d.techSub, "#18181B"],
    ...(j ? [[`Présents le ${j.jm}`, int(j.presents), j.absents ? `${j.absents} ${j.absents > 1 ? "absents" : "absent"} · ${j.motifs}` : "aucun absent", "#18181B"] as [string, string, string, string]] : []),
    [d.depuis ? `Départs depuis ${d.depuis}` : "Départs", int(d.departs.length), `dont ${d.departsFrigo} ${d.departsFrigo > 1 ? "frigoristes" : "frigoriste"}`, d.departs.length ? "#A8401F" : "#18181B"],
  ];

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Équipes" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {actTabs.map(([id, label, n, hot]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => go(id)}>{label}
              <span className="th-cnt n" style={id === "rt" ? { background: "#E3ECF4", color: "#2E4A63" } : { background: hot ? "#F4E3CF" : "#EFEEEA", color: hot ? "#8A4B12" : "#71706B" }}>{n}</span></button>))}
          <span style={{ width: 1, height: 18, background: "rgba(24,24,27,.14)", margin: "0 10px 10px" }} aria-hidden="true" />
          {([["eff", "Effectifs"], ["dep", "Départs"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => go(id)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></svg>{label}</button>))}
        </div>
        <div role="group" aria-label="Périmètre" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2", marginBottom: 5 }}>
          {SITES.map(([key, label]) => <button key={key} className={`th-seg${site === key ? " on" : ""}`} aria-pressed={site === key} onClick={() => { setSite(key); setSel(null); }}>{label}</button>)}
        </div>
      </div>

      <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
        <section className="th-sec" style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 28, boxSizing: "border-box" }}>
          {!isData && <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 680 }}>
            <span style={{ fontSize: 12.5, color: "#71706B" }}>{heads[tab][0]} · {d.label}</span>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.35 }}>{heads[tab][1]}</h1>
          </div>}
          {err && <span role="alert" style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}

          {tab === "dec" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {d.dec.map((m) => { const dn = !!J[m.cle]; return (
              <div key={m.cle} style={{ display: "flex", flexDirection: "column", gap: 12, padding: 18, borderRadius: 12, background: "#F6F5F1", opacity: dn ? 0.45 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: m.c, flex: "0 0 8px" }} />
                  <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>{m.t}</span><span className="n" style={{ fontSize: 15, whiteSpace: "nowrap" }}>{m.v}</span></div>
                <p style={{ margin: "0 0 0 20px", lineHeight: 1.55, color: "#3F3E3A" }}>{m.s}</p>
                <div style={{ marginLeft: 20, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className={`th-btn${dn ? "" : " p"}`} disabled={busy === m.cle} onClick={() => save(m.cle, dn ? null : "traite")}>{busy === m.cle ? "Enregistrement…" : dn ? "Traité · annuler" : "Marquer comme traité"}</button>
                  {m.href && <Link className="th-btn" href={m.href}>{m.hrefLabel}</Link>}
                  <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{m.src}</span></div>
              </div>); })}
            {d.dec.length === 0 && <span style={{ color: "#71706B" }}>Rien à signaler sur ce périmètre.</span>}
          </div>}

          {tab === "val" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {d.val.map((v) => <ValCard key={v.cle} v={v} ok={!!J[v.cle]} save={save} />)}
            <Link className="th-btn" href="/terrain" style={{ alignSelf: "flex-start" }}>Voir les visites planifiées</Link>
          </div>}

          {tab === "rt" && <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 720 }}>
            {d.rt.map((r) => { const on = !!J[r.cle]; return (
              <button key={r.id} className="th-row" aria-pressed={sel === r.id} onClick={() => setSel(sel === r.id ? null : r.id)} style={{ background: sel === r.id ? "#F1F0EC" : undefined }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontWeight: 500 }}>{r.t}</span><span style={{ fontSize: 12.5, color: "#71706B" }}>{r.scope}</span></span>
                <span style={{ fontSize: 12, color: on ? "#3D6E96" : "#A3A29C" }}>{on ? "Confiée" : "À confier"}</span>
                <span aria-hidden="true" style={{ width: 30, height: 18, borderRadius: 9, position: "relative", flex: "0 0 30px", background: on ? "#3D6E96" : "#DAD9D4" }}>
                  <i style={{ position: "absolute", top: 2, left: on ? 14 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }} /></span>
              </button>); })}
          </div>}

          {tab === "eff" && <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            <div style={{ display: "flex", flexWrap: "wrap", rowGap: 18 }}>
              {kpi.map(([l, v, s, c]) => (
                <div key={l} style={{ flex: "1 1 140px", padding: "0 20px 0 0", marginRight: 20, borderRight: line, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 12, color: "#71706B" }}>{l}</span><span className="n" style={{ fontSize: 21, fontWeight: 500, color: c }}>{v}</span><span style={{ fontSize: 11.5, color: "#A3A29C" }}>{s}</span></div>))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><H2>Techniciens par niveau</H2><span style={{ fontSize: 12, color: "#71706B" }}>techniciens actifs au 01/12 · {d.label}</span></div>
              <table className="th-t"><thead><tr><th scope="col" style={{ width: "50%", paddingLeft: 0 }}>Niveau</th><th scope="col" style={{ width: "25%", textAlign: "right" }}>Techniciens</th><th scope="col" style={{ width: "25%", textAlign: "right" }}>Part</th></tr></thead>
                <tbody>{d.niveaux.map((r) => (<tr key={r.niveau}><th scope="row" style={{ paddingLeft: 0 }}>{cap(r.niveau)}</th><td className="n" style={{ textAlign: "right" }}>{int(r.n)}</td>
                  <td className="n" style={{ textAlign: "right" }}>{pct((100 * r.n) / Math.max(1, d.techs))}</td></tr>))}</tbody></table>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><H2>Présence et charge planifiée</H2><span style={{ fontSize: 12, color: "#71706B" }}>{data.periode} · planning RH et visites planifiées</span></div>
              <div style={{ overflowX: "auto" }}><table className="th-t" style={{ minWidth: 560 }}><thead><tr><th scope="col" style={{ paddingLeft: 0 }}>Jour</th><th scope="col" style={{ textAlign: "right" }}>Présents</th><th scope="col">Absents</th>
                <th scope="col" style={{ textAlign: "right" }}>Astreinte</th><th scope="col" style={{ textAlign: "right" }}>Visites</th><th scope="col" style={{ textAlign: "right" }}>Présents sans visite</th></tr></thead>
                <tbody>{d.jours.map((r) => (<tr key={r.date}><th scope="row" className="n" style={{ paddingLeft: 0 }}>{r.jm}</th><td className="n" style={{ textAlign: "right" }}>{int(r.presents)}</td>
                  <td style={{ color: r.absents ? "#18181B" : "#A3A29C" }}>{r.absents ? `${r.absents} · ${r.motifs}` : "aucun"}</td><td className="n" style={{ textAlign: "right" }}>{int(r.astreinte)}</td>
                  <td className="n" style={{ textAlign: "right" }}>{int(r.visites)}</td><td className="n" style={{ textAlign: "right" }}>{int(r.libres)}</td></tr>))}</tbody></table></div>
            </div>
          </div>}

          {tab === "dep" && <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><H2>Départs enregistrés</H2>
              <span style={{ fontSize: 12, color: "#71706B" }}>{d.departs.length ? `${d.departs.length} ${d.departs.length > 1 ? "départs" : "départ"} depuis ${d.depuis} · ${d.nonRemplaces} sans entrée au même poste depuis` : "aucun départ enregistré"}</span></div>
            <div style={{ overflowX: "auto" }}><table className="th-t" style={{ minWidth: 520 }}><thead><tr><th scope="col" style={{ width: "20%", paddingLeft: 0 }}>Date de sortie</th><th scope="col" style={{ width: "15%" }}>Agence</th>
              <th scope="col" style={{ width: "40%" }}>Poste</th><th scope="col" style={{ width: "25%" }}>Entrée au même poste</th></tr></thead>
              <tbody>{d.departs.map((r, i) => (<tr key={i}><th scope="row" className="n" style={{ paddingLeft: 0 }}>{r.date}</th><td>{r.ville}</td><td>{r.poste}</td>
                <td className={r.suite ? "n" : undefined} style={{ color: r.suite ? "#18181B" : "#A8401F" }}>{r.suite ?? "aucune"}</td></tr>))}</tbody></table></div>
          </div>}
        </section>

        <aside aria-label="Maud" className="th-oct" style={{ flex: "1 1 320px", padding: "28px 26px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box", background: "#FAFAF8" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#F1F0EC", boxShadow: "0 0 0 .5px rgba(24,24,27,.1)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <i style={{ width: 0, height: 0, borderLeft: "8px solid transparent", borderRight: "8px solid transparent", borderBottom: "14px solid #B39DC2" }} /></span>
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontWeight: 500 }}>Maud</span><span style={{ fontSize: 12, color: "#71706B" }}>Équipes · effectifs et présence</span></div>
          </div>
          {cur ? <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.35 }}>{cur.t}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Ce que je ferai</span><span style={{ lineHeight: 1.55 }}>{cur.how}</span></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Pourquoi</span><span style={{ lineHeight: 1.55, color: "#3F3E3A" }}>{cur.why}</span></div>
            <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{cur.src}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="th-btn p" disabled={busy === cur.cle} onClick={() => save(cur.cle, J[cur.cle] ? null : "confie")}>{busy === cur.cle ? "Enregistrement…" : J[cur.cle] ? "Reprendre la main" : "Confier à Maud"}</button>
              <button className="th-btn" onClick={() => setSel(null)}>Fermer</button></div>
            <span style={{ fontSize: 12, color: "#71706B", lineHeight: 1.5 }}>Confier inscrit votre accord au journal. Aujourd’hui, ce signalement est recalculé à chaque ouverture de cette page ; rien n’est envoyé automatiquement.</span>
          </div> : <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>{isData
              ? "Vous êtes dans les données. Les effectifs sont consultables ici ; ce qui demande une décision reste dans les onglets de gauche."
              : `Je tiens les effectifs, les congés et la présence à partir du registre RH (${int(data.nSalaries)} salariés) et du planning de ${int(data.nPlanning)} techniciens, ${data.periode}. Je vous signale ce qui touche le terrain ; les décisions sur les personnes restent les vôtres.`}</p>
            {isData && <button className="th-btn p" onClick={() => go("dec")} style={{ alignSelf: "flex-start" }}>Revenir à ce qui vous attend · {nAct}</button>}
          </div>}
          <div style={{ marginTop: "auto", paddingTop: 16, borderTop: line, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, color: "#71706B" }}>Traité avec Maud</span><span className="n" style={{ fontSize: 20 }}>{int(nDone)}</span>
            <span style={{ fontSize: 12, color: "#A3A29C" }}>Compté à partir de vos décisions et validations.</span></div>
        </aside>
      </div>
    </>
  );
}
