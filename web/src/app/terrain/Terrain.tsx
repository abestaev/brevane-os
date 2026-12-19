"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Terrain as Data, ScopeKey, Doc } from "@/lib/terrain";
import { eur, int } from "@/lib/fmt";
import AutoRefresh from "./AutoRefresh";

export type Tab = "dec" | "val" | "rt" | "plan" | "ind" | "live";

const SITES: [ScopeKey, string][] = [["ALL", "Consolidé"], ["IDF", "Paris"], ["LYO", "Lyon"]];
const DATA_TABS: [Tab, string][] = [["plan", "Planning"], ["ind", "Retours et pièces"], ["live", "Terrain en direct"]];
const MOTS = ["Aucun sujet", "Un sujet", "Deux sujets", "Trois sujets", "Quatre sujets"];
const line = ".5px solid rgba(24,24,27,.1)";
const H2 = ({ children }: { children: React.ReactNode }) => <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{children}</h2>;
const jm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

function Feed({ items, vide }: { items: Doc[]; vide: string }) {
  if (items.length === 0) return <p style={{ margin: 0, fontSize: 13, color: "#71706B", lineHeight: 1.55 }}>{vide} Dictez une intervention dans l’appli technicien.</p>;
  return (
    <ul className="iv-feed">{items.map((x) => (
      <li key={x.id}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span style={{ fontWeight: 500 }}>{x.client_nom ?? "—"}{x.objet ? ` · ${x.objet}` : ""}</span>
          <span className="n" style={{ whiteSpace: "nowrap" }}>{eur(x.total_ht, 2)} HT</span></div>
        <span className="n" style={{ fontSize: 11.5, color: "#71706B" }}>{x.id} · {x.technicien} · {x.quand}</span>
        {x.payload?.lignes?.length ? <span style={{ fontSize: 12.5, color: "#3F3E3A", lineHeight: 1.5 }}>{x.payload.lignes.map((l) => `${l.quantite}× ${l.libelle}`).join(" · ")}</span> : null}
        {x.payload?.regle && <span style={{ fontSize: 12, color: "#71706B" }}>{x.payload.regle}</span>}
        {x.transcript && <details><summary>Dictée du technicien</summary><p>« {x.transcript} »</p></details>}
      </li>))}</ul>
  );
}

export default function Terrain({ data, initialTab }: { data: Data; initialTab: Tab }) {
  const router = useRouter();
  const [site, setSite] = useState<ScopeKey>("ALL");
  const [tab, setTab] = useState<Tab>(initialTab);
  const [sel, setSel] = useState<string | null>(null);
  const [cren, setCren] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, string | null>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const d = data.scopes[site];
  const etat = (cle: string) => (cle in local ? local[cle] : data.journal[cle]?.etat ?? null);
  const go = (t: Tab) => { setTab(t); setSel(null); };

  // Human decisions go to the shared journal (app_actions); etat = null undoes one.
  async function act(cle: string, e: string | null, note?: string) {
    setBusy(cle); setErr("");
    try {
      const res = await fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle, etat: e, note }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      setLocal((l) => ({ ...l, [cle]: e })); router.refresh();
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)); }
    finally { setBusy(null); }
  }

  const kDec = (id: string) => `terrain:dec:${site}:${id}`, kVal = (id: string) => `terrain:val:${id}`, kRt = (id: string) => `terrain:rt:${id}`;
  const nDec = d.dec.filter((m) => !etat(kDec(m.id))).length, nVal = d.val.filter((m) => !etat(kVal(m.id))).length, nAct = nDec + nVal;
  const nOn = d.rt.filter((r) => r.live || etat(kRt(r.id))).length;
  const nDone = [...new Set([...Object.keys(data.journal), ...Object.keys(local)])].filter((k) => /^terrain:(dec|val):/.test(k) && etat(k)).length;
  const isData = tab === "plan" || tab === "ind" || tab === "live";
  const cur = tab === "rt" ? d.rt.find((r) => r.id === sel) : undefined;
  const curOn = cur ? !!etat(kRt(cur.id)) : false;
  const crenOk = cren && d.creneaux.includes(cren) ? cren : null;
  const rows = crenOk ? d.jour.filter((v) => v.creneau === crenOk) : d.jour;
  const fs = d.site ? data.fs.filter((x) => x.site === d.site) : data.fs, ds = d.site ? data.ds.filter((x) => x.site === d.site) : data.ds;

  const heads: Record<string, [string, string]> = {
    dec: ["À décider", d.dec.length ? `${MOTS[d.dec.length] ?? `${d.dec.length} sujets`} de planning ${d.dec.length > 1 ? "demandent" : "demande"} votre arbitrage.` : "Aucun sujet de planning ne demande votre arbitrage."],
    val: ["À valider", d.val.length ? "Gaspard a préparé ces changements et ces messages." : `Rien à valider pour le ${jm(data.jour)} sur ce périmètre.`],
    rt: ["Confié aux agents", "Ce que Gaspard prépare, une fois que vous le lui confiez."],
  };
  const actTabs: [Tab, string, string, boolean][] = [["dec", "À décider", String(nDec), nDec > 0], ["val", "À valider", String(nVal), nVal > 0], ["rt", "Confié aux agents", `${nOn}/${d.rt.length}`, false]];
  const liveKpi: [string, string, string][] = [
    ["Factures émises depuis l’appli", int(d.app.nf), `${eur(d.app.hf, 2)} HT`],
    ["Devis émis depuis l’appli", int(d.app.nd), `${eur(d.app.hd, 2)} HT`],
    ["Dernière dictée reçue", data.dernier ?? "—", "deux agences"],
  ];

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Interventions" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {actTabs.map(([id, label, n, hot]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => go(id)}>{label}
              <span className="th-cnt n" style={id === "rt" ? { background: "#E3ECF4", color: "#2E4A63" } : { background: hot ? "#F4E3CF" : "#EFEEEA", color: hot ? "#8A4B12" : "#71706B" }}>{n}</span></button>))}
          <span style={{ width: 1, height: 18, background: "rgba(24,24,27,.14)", margin: "0 10px 10px" }} aria-hidden="true" />
          {DATA_TABS.map(([id, label]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => go(id)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></svg>{label}</button>))}
        </div>
        <div role="group" aria-label="Périmètre" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2", marginBottom: 5 }}>
          {SITES.map(([key, label]) => <button key={key} className={`th-seg${site === key ? " on" : ""}`} aria-pressed={site === key} onClick={() => setSite(key)}>{label}</button>)}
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
            {d.dec.map((m) => { const k = kDec(m.id), dn = !!etat(k); return (
              <div key={k} style={{ display: "flex", flexDirection: "column", gap: 12, padding: 18, borderRadius: 12, background: "#F6F5F1", opacity: dn ? 0.45 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: m.c, flex: "0 0 8px" }} />
                  <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>{m.t}</span><span className="n" style={{ fontSize: 15 }}>{m.v}</span></div>
                <p style={{ margin: "0 0 0 20px", lineHeight: 1.55, color: "#3F3E3A" }}>{m.s}</p>
                <div style={{ marginLeft: 20, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className={dn ? "th-btn" : "th-btn p"} disabled={busy === k} onClick={() => act(k, dn ? null : "traite", m.t)}>{dn ? "Traité · annuler" : "Marquer comme traité"}</button>
                  {m.id === "conf" && d.val.length > 0 && <button className="th-btn" onClick={() => go("val")}>Voir les réaffectations proposées</button>}
                  {m.id === "wait" && <button className="th-btn" onClick={() => go("ind")}>Voir les retours et pièces</button>}
                  {(m.id === "charge" || m.id === "vide") && <button className="th-btn" onClick={() => go("plan")}>Voir le planning du jour</button>}
                  <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{m.src}</span></div>
              </div>); })}
          </div>}

          {tab === "val" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {d.val.map((m) => { const k = kVal(m.id), ok = !!etat(k); return (
              <div key={k} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 18, borderRadius: 12, boxShadow: "0 0 0 .5px rgba(24,24,27,.12)", opacity: ok ? 0.55 : 1 }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}><span style={{ fontSize: 12, color: "#71706B", flex: "0 0 auto" }}>{m.kind}</span>
                  <Link className="iv-link" href={`/fiche?ref=${encodeURIComponent(m.client_ref)}`} style={{ flex: 1, fontWeight: 500 }}>{m.t}</Link><span className="n" style={{ fontSize: 12, color: "#71706B" }}>{m.v}</span></div>
                <div style={{ padding: "12px 14px", borderRadius: 8, background: "#F6F5F1", fontSize: 13, lineHeight: 1.6, color: "#2B2A27", whiteSpace: "pre-line" }}>{m.body}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className={ok ? "th-btn" : "th-btn p"} disabled={busy === k} onClick={() => act(k, ok ? null : "valide", m.journal)}>{ok ? "Validé · annuler" : "Valider"}</button>
                  <span style={{ fontSize: 12, color: "#71706B" }}>{ok ? "Validé et inscrit au journal." : m.note}</span></div>
              </div>); })}
            {d.val.length === 0 && <button className="th-btn" onClick={() => go("plan")} style={{ alignSelf: "flex-start" }}>Voir le planning du jour</button>}
          </div>}

          {tab === "rt" && <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 720 }}>
            {d.rt.map((r) => { const on = !!etat(kRt(r.id)); return (
              <button key={r.id} className="th-row" aria-pressed={sel === r.id} onClick={() => setSel(sel === r.id ? null : r.id)} style={{ background: sel === r.id ? "#F1F0EC" : undefined }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontWeight: 500 }}>{r.t}</span><span style={{ fontSize: 12.5, color: "#71706B" }}>{r.scope}</span></span>
                <span style={{ fontSize: 12, color: r.live || on ? "#3D6E96" : "#A3A29C" }}>{r.live ? "En service" : on ? "Confiée" : "À confier"}</span>
                {r.live ? <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#A3A29C" strokeWidth="2" aria-hidden="true" style={{ flex: "0 0 30px" }}><path d="m9 6 6 6-6 6" /></svg>
                  : <span className={`iv-sw${on ? " on" : ""}`} aria-hidden="true"><i /></span>}
              </button>); })}
          </div>}

          {tab === "plan" && <div className="iv-dt">
            <div style={{ display: "flex", flexWrap: "wrap", rowGap: 18 }}>
              {d.kpi.map(([l, v, s, c]) => (
                <div key={l} style={{ flex: "1 1 140px", padding: "0 20px 0 0", marginRight: 20, borderRight: line, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 12, color: "#71706B" }}>{l}</span><span className="n" style={{ fontSize: 21, fontWeight: 500, color: c }}>{v}</span><span style={{ fontSize: 11.5, color: "#A3A29C" }}>{s}</span></div>))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <H2>Visites du {jm(data.jour)}{crenOk ? ` · ${crenOk.replace("-", "–")}` : ""} · {int(rows.length)} visite{rows.length > 1 ? "s" : ""} · {d.label}</H2>
                <div role="group" aria-label="Créneau" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#EFEEEA", flexWrap: "wrap" }}>
                  <button className={`th-seg${!crenOk ? " on" : ""}`} aria-pressed={!crenOk} onClick={() => setCren(null)}>Journée</button>
                  {d.creneaux.map((c) => <button key={c} className={`th-seg n${crenOk === c ? " on" : ""}`} aria-pressed={crenOk === c} onClick={() => setCren(c)}>{c.replace("-", "–")}</button>)}
                </div>
              </div>
              <div className="iv-scroll"><table className="th-t"><thead><tr><th scope="col" style={{ width: "13%", paddingLeft: 0 }}>Créneau</th><th scope="col" style={{ width: "31%" }}>Client</th><th scope="col" style={{ width: "14%" }}>Type</th>
                <th scope="col" style={{ width: "10%" }}>Priorité</th><th scope="col" style={{ width: "19%" }}>Technicien</th><th scope="col" style={{ width: "13%" }}>Statut</th></tr></thead>
                <tbody>{rows.map((v) => (
                  <tr key={v.id}><th scope="row" className="n" style={{ paddingLeft: 0 }}>{v.creneau}</th>
                    <td><Link className="iv-link" href={`/fiche?ref=${encodeURIComponent(v.client_ref)}`}>{v.client}</Link></td><td>{v.type_label}</td>
                    <td className="n" style={{ color: v.priorite === "P1" ? "#A8401F" : "#18181B" }}>{v.priorite ?? "—"}</td><td>{v.tech}</td>
                    <td style={{ color: v.statut === "en_cours" ? "#3D6E96" : v.statut === "en_attente_piece" ? "#A35A14" : "#18181B" }}>{v.statut_label}</td></tr>))}
                  {rows.length === 0 && <tr><td colSpan={6} style={{ color: "#71706B", paddingLeft: 0 }}>Aucune visite planifiée ce jour-là sur ce périmètre.</td></tr>}</tbody></table></div>
              <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>planif · salaries · clients</span>
            </div>
          </div>}

          {tab === "ind" && <div className="iv-dt">
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxWidth: 620 }}>
              <h2 style={{ margin: "0 0 4px", fontSize: 13, fontWeight: 500 }}>Ce que coûtent les retours · {d.label}</h2>
              {d.retours.map(([t, v]) => (<div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 0", borderBottom: ".5px solid rgba(24,24,27,.08)" }}>
                <span style={{ lineHeight: 1.4 }}>{t}</span><span className="n" style={{ whiteSpace: "nowrap" }}>{v}</span></div>))}
              <span className="n" style={{ fontSize: 11, color: "#A3A29C", marginTop: 6 }}>planif · stock_magasins · kit_tech · stock_vehicules</span>
              <span style={{ fontSize: 12.5, color: "#71706B", lineHeight: 1.5, marginTop: 6 }}>Chaque pièce manquée au camion vaut un retour chez le client, qui n’est jamais refacturé. Les coûts sont des estimations : nombre de retours × coût d’un retour.</span>
              <Link className="th-btn" href="/kit" style={{ alignSelf: "flex-start", marginTop: 8 }}>Ouvrir le kit camion</Link>
            </div>
          </div>}

          {tab === "live" && <div className="iv-dt">
            <AutoRefresh />
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 720 }}>
              <span style={{ fontSize: 12.5, color: "#71706B" }}><i className="iv-live" aria-hidden="true" />Terrain en direct · {d.label} · mise à jour automatique toutes les 10 s</span>
              <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>Ce que les techniciens dictent dans l’appli arrive ici en quelques secondes : facture prête le jour même, devis chiffré sans passer par l’ADV.</p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", rowGap: 18 }}>
              {liveKpi.map(([l, v, s]) => (
                <div key={l} style={{ flex: "1 1 140px", padding: "0 20px 0 0", marginRight: 20, borderRight: line, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 12, color: "#71706B" }}>{l}</span><span className="n" style={{ fontSize: 21, fontWeight: 500 }}>{v}</span><span style={{ fontSize: 11.5, color: "#A3A29C" }}>{s}</span></div>))}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 40 }}>
              <div style={{ flex: "1 1 300px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}><H2>Factures du terrain</H2><Feed items={fs} vide="Aucune facture pour l’instant sur ce périmètre." /></div>
              <div style={{ flex: "1 1 300px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}><H2>Devis du terrain</H2><Feed items={ds} vide="Aucun devis pour l’instant sur ce périmètre." /></div>
            </div>
            <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>app_factures · app_devis · clients · salaries</span>
          </div>}
        </section>

        <aside aria-label="Gaspard" className="th-oct" style={{ flex: "1 1 320px", padding: "28px 26px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box", background: "#FAFAF8" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#F1F0EC", boxShadow: "0 0 0 .5px rgba(24,24,27,.1)", display: "flex", alignItems: "center", justifyContent: "center" }}><i style={{ width: 14, height: 14, borderRadius: 4, background: "#8FA98B" }} /></span>
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontWeight: 500 }}>Gaspard</span><span style={{ fontSize: 12, color: "#71706B" }}>Interventions · tient le planning</span></div>
          </div>
          {cur ? <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.35 }}>{cur.t}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>{cur.live ? "Ce qui est en service" : "Ce que je ferai"}</span><span style={{ lineHeight: 1.55 }}>{cur.how}</span></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Pourquoi</span><span style={{ lineHeight: 1.55, color: "#3F3E3A" }}>{cur.why}</span></div>
            <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{cur.src}</span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {cur.live ? <button className="th-btn p" onClick={() => go("live")}>Voir le terrain en direct</button>
                : <button className="th-btn p" disabled={busy === kRt(cur.id)} onClick={() => act(kRt(cur.id), curOn ? null : "confiee", cur.t)}>{curOn ? "Reprendre la main" : "Confier à Gaspard"}</button>}
              <button className="th-btn" onClick={() => setSel(null)}>Fermer</button></div>
            <span style={{ fontSize: 12, color: "#71706B", lineHeight: 1.5 }}>{cur.live ? "Les factures et devis dictés arrivent dans l’onglet « Terrain en direct »."
              : curOn ? "Votre accord est inscrit au journal. Rien n’est envoyé ni modifié au planning sans votre validation."
              : "Confier inscrit votre accord au journal. Je vous montre toujours le premier cas avant d’agir seul."}</span>
          </div> : <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>{isData
              ? "Vous êtes dans les données. Tout le planning est consultable ici ; ce qui demande une décision reste dans les onglets de gauche."
              : `J’ai croisé les ${int(data.nVisites)} visites planifiées ${data.semaine} avec la présence des ${int(data.nTechs)} techniciens concernés et le stock des pièces attendues. Je repère les conflits et les retours bloqués, je prépare les messages aux clients ; vous décidez des réaffectations.`}</p>
            {isData && <button className="th-btn p" onClick={() => go("dec")} style={{ alignSelf: "flex-start" }}>Revenir à ce qui vous attend · {nAct}</button>}
          </div>}
          <div style={{ marginTop: "auto", paddingTop: 16, borderTop: line, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, color: "#71706B" }}>Traité avec Gaspard</span><span className="n" style={{ fontSize: 20 }}>{int(nDone)}</span>
            <span style={{ fontSize: 12, color: "#A3A29C" }}>Compté à partir de vos décisions et validations.</span></div>
        </aside>
      </div>
    </>
  );
}
