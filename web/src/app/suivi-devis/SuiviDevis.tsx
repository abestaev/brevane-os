"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Suivi, DevisOuvert, ScopeKey } from "@/lib/suivi-devis";
import { eur, int } from "@/lib/fmt";
import AutoRefresh from "../terrain/AutoRefresh";
import "./suivi-devis.css";

type Tab = "pipe" | "rel" | "env" | "rt" | "perf";
type K = "draft" | "sent" | "due" | "relance" | "won" | "lost";
type V = DevisOuvert & { k: K; a: number; left: number; flag: string };

const SITES: [ScopeKey, string][] = [["ALL", "Consolidé"], ["IDF", "Paris"], ["LYO", "Lyon"]];
const SCOPE: Record<ScopeKey, string> = { ALL: "Paris et Lyon", IDF: "Paris", LYO: "Lyon" };
const STL: Record<K, [string, string, string]> = {
  draft: ["À envoyer", "#EFEEEA", "#4A4944"], sent: ["Envoyé", "#E3ECF4", "#2E4A63"], due: ["À relancer", "#F4E3CF", "#8A4B12"],
  relance: ["Relancé", "#E3ECF4", "#2E4A63"], won: ["Gagné", "#E4ECE2", "#3E5A3A"], lost: ["Perdu", "#F8E9E2", "#7A2A14"],
};
const ETAT_K: Record<string, K> = { gagne: "won", perdu: "lost", relance: "relance", envoye: "sent" };
const MOTIFS = ["Prix", "Délai", "Concurrent", "Projet abandonné"];
const ORIGINE: Record<string, string> = { entrant: "Demande entrante reçue", commercial: "Demande remontée par le commercial", prospection: "Demande issue de la prospection", intervention: "Demande issue d’une intervention" };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const short = (o: string) => o.replace("Installation chambre froide / cuisine complète", "Installation complète").replace("Remplacement", "Rempl.");
const jm = (s: string | null | undefined) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "—");
const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/’/g, "'");
const pct = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
const sum = (a: { montant_ht: number }[]) => a.reduce((x, d) => x + d.montant_ht, 0);
const cle = (id: string) => `devis:etat:${id}`;
const line = ".5px solid rgba(24,24,27,.1)";
const grey = "#686762";

export default function SuiviDevis({ data }: { data: Suivi }) {
  const router = useRouter();
  const J = data.journal;
  const view = (d: DevisOuvert): V => {
    const e = J[cle(d.devis_id)]?.etat;
    const k: K = (e && ETAT_K[e]) || (d.statut === "a_envoyer" ? "draft" : d.age > 7 ? "due" : "sent");
    const a = e === "envoye" ? 0 : d.age;
    return { ...d, k, a, left: data.maxAccept - a, flag: d.du_ttc > 2000 ? `Impayé ${eur(d.du_ttc)}` : "" };
  };
  // Quotes just dictated in the apps come first, then the ones whose client already owes money, then the biggest.
  const prio = (x: V, y: V) => Number(!!y.dicte) - Number(!!x.dicte) || Number(!!y.flag) - Number(!!x.flag) || y.montant_ht - x.montant_ht;

  const [site, setSite] = useState<ScopeKey>("ALL");
  const [tab, setTab] = useState<Tab>("pipe");
  const [sel, setSel] = useState<string | null>(() => data.open.map(view).filter((v) => v.k === "due").sort(prio)[0]?.devis_id ?? null);
  const [query, setQuery] = useState("");
  const [txt, setTxt] = useState<Record<string, string>>({});
  const [wide, setWide] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const views = data.open.filter((d) => site === "ALL" || d.s === site).map(view);
  const hit = (d: V) => !query || norm(`${d.nom} ${d.devis_id} ${d.ville ?? ""}`).includes(norm(query));
  const by = (k: K) => views.filter((v) => v.k === k);
  const due = by("due").sort((x, y) => y.a - x.a), draft = by("draft").sort((x, y) => y.a - x.a);
  const sent = by("sent"), rel = by("relance"), won = by("won"), lost = by("lost");
  const P = data.perf[site];
  const taux = (i: number) => (P.b[i].n ? (100 * P.b[i].acc) / P.b[i].n : 0);
  const apres = P.b.slice(1).reduce((x, b) => ({ n: x.n + b.n, acc: x.acc + b.acc }), { n: 0, acc: 0 });
  const gagneDepuis = `${jm(data.gagneDepuis)}`;

  async function post(url: string, body: unknown, tag: string) {
    setBusy(tag); setErr("");
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || r.statusText);
      return j;
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return null; }
    finally { setBusy(""); }
  }
  /** Writes a human decision to the shared journal, then reloads the server data. */
  async function act(key: string, etat: string | null, note?: string) {
    if (await post("/api/action", { cle: key, etat, note }, key)) router.refresh();
  }
  async function rediger(id: string) {
    const j = await post("/api/suivi-devis", { devis_id: id }, `draft:${id}`);
    if (j?.message) setTxt((t) => ({ ...t, [id]: j.message }));
  }

  const col = (l: string, c: string, a: V[], empty: string, n?: number, s?: number) => {
    const f = a.filter(hit).sort(prio), items = wide[l] ? f : f.slice(0, 7), rest = f.length - items.length;
    return { l, c, items, rest, n: int(n ?? a.length), sum: `${eur(s ?? sum(a))} HT`, empty: f.length ? "" : query ? "Aucun résultat" : empty };
  };
  const cols = [
    col("À envoyer", "#A3A29C", draft, "Tout est parti."),
    col("Envoyé", "#6E9BC3", sent, "Rien d’envoyé depuis 7 jours."),
    col("À relancer", "#D4862F", due, "Aucune relance en attente."),
    col("Relancé", "#3D6E96", rel, "Les relances que vous validez arrivent ici."),
    col(`Gagné depuis le ${gagneDepuis}`, "#6F8C6B", won, "Marquez un devis comme gagné pour l’ajouter.", P.won.n + won.length, P.won.ht + sum(won)),
  ];
  const list = (tab === "env" ? draft : due).filter(hit);

  const R: [string, string, string][] = [
    ["r7", "Relancer après 7 jours, puis 14 et 30", `Un courriel court à chaque étape, arrêté dès que le client répond. ${int(due.length)} devis envoyés depuis plus de 7 jours sont sans réponse (${SCOPE[site]}).`],
    ["env", "Signaler les devis non partis sous 2 jours", `Alerte au rédacteur du devis. ${int(draft.filter((d) => d.a > 2).length)} devis attendent depuis plus de 2 jours ; envoyé sous 2 jours, un devis est accepté dans ${pct(taux(0))} des cas, contre ${pct(apres.n ? (100 * apres.acc) / apres.n : 0)} au-delà.`],
    ["rap", "Créer le devis depuis le rapport du technicien", `${int(data.nInterv)} devis de l’historique viennent d’une intervention. ${int(data.nApp)} devis ${data.nApp > 1 ? "ont été dictés" : "a été dicté"} depuis l’appli terrain${data.nApp ? `, pour ${eur(data.appHt)} HT` : ""}.`],
    ["imp", "Prévenir si le client a des impayés", `${int(views.filter((d) => d.du_ttc > 0 && d.k !== "won" && d.k !== "lost").length)} devis ouverts concernent un client qui a des factures échues. Lise le signale avant toute relance.`],
  ];
  const rKey = (id: string) => `devis:routine:${id}`;
  const nOn = R.filter(([id]) => J[rKey(id)]).length;

  const H: Record<Tab, [string, string]> = {
    pipe: ["Pipeline", `${int(due.length)} devis attendent une relance, pour ${eur(sum(due))} HT.`],
    rel: ["À relancer", "Envoyés depuis plus de 7 jours, sans réponse. Les plus urgents d’abord."],
    env: ["À envoyer", "Demandes reçues dont le devis n’est pas encore parti."],
    rt: ["Confié aux agents", "Ce que vous demandez à Lise de prendre en charge."],
    perf: ["Résultats", `Un devis envoyé sous 2 jours est accepté dans ${Math.round(taux(0))} % des cas.`],
  };
  const actTabs: [Tab, string, string, boolean][] = [["pipe", "Pipeline", int(views.length), true], ["rel", "À relancer", int(due.length), false],
    ["env", "À envoyer", int(draft.length), false], ["rt", "Confié aux agents", `${nOn}/${R.length}`, true]];
  const hasSearch = tab === "pipe" || tab === "rel" || tab === "env";

  const q = tab !== "rt" && tab !== "perf" ? views.find((v) => v.devis_id === sel) : undefined;
  const je = q ? J[cle(q.devis_id)] : undefined;
  const writable = !!q && (q.k === "draft" || q.k === "due" || q.k === "sent");
  const open = !!q && q.k !== "won" && q.k !== "lost";
  const warn = !q || !open ? "" : q.du_ttc > 300 ? `Ce client doit déjà ${eur(q.du_ttc)} TTC (${q.nb_dues} facture${q.nb_dues > 1 ? "s échues" : " échue"}). Parlez du règlement avant de conclure ce devis.`
    : q.k === "due" && q.left <= 10 ? `Plus que ${Math.max(q.left, 0)} jour${q.left > 1 ? "s" : ""} : aucun devis n’a été accepté au-delà de ${data.maxAccept} jours.` : "";
  const hist: { d: string; t: string }[] = [];
  if (q) {
    hist.push({ d: jm(q.date_demande), t: q.dicte ? `Devis dicté par ${q.redacteur}${q.intervention_liee ? ` pendant l’intervention ${q.intervention_liee}` : " dans l’appli commerciale"}`
      : q.intervention_liee ? `Demande issue de l’intervention ${q.intervention_liee}` : ORIGINE[q.origine] ?? "Demande reçue" });
    if (q.date_envoi) hist.push({ d: jm(q.date_envoi), t: `Devis envoyé par ${q.redacteur}` });
    if (je) hist.push({ d: jm(je.created_at), t: je.etat === "envoye" ? "Envoi validé dans Brévane OS" : je.etat === "relance" ? "Relance validée dans Brévane OS" : je.etat === "gagne" ? "Marqué comme gagné" : `Marqué comme perdu${je.note ? ` : ${je.note.toLowerCase()}` : ""}` });
    else if (q.date_envoi) hist.push({ d: "—", t: "Aucune relance enregistrée" });
  }
  const draftTxt = q ? txt[q.devis_id] : undefined;
  const drafting = !!q && busy === `draft:${q.devis_id}`;
  const saving = !!q && busy === cle(q.devis_id);

  return (
    <>
      <AutoRefresh ms={15000} />
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Devis" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {actTabs.map(([id, label, n, blue]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}
              <span className="th-cnt n" style={blue ? { background: "#E3ECF4", color: "#2E4A63" } : { background: "#F4E3CF", color: "#8A4B12" }}>{n}</span></button>))}
          <span style={{ width: 1, height: 18, background: "rgba(24,24,27,.14)", margin: "0 10px 10px" }} aria-hidden="true" />
          <button className={`th-tab${tab === "perf" ? " on" : ""}`} role="tab" aria-selected={tab === "perf"} onClick={() => setTab("perf")}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></svg>Résultats</button>
        </div>
        <div role="group" aria-label="Périmètre" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2", marginBottom: 5 }}>
          {SITES.map(([key, label]) => <button key={key} className={`th-seg${site === key ? " on" : ""}`} aria-pressed={site === key} onClick={() => setSite(key)}>{label}</button>)}
        </div>
      </div>

      <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
        <section className="dv-sec" style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20, boxSizing: "border-box" }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 600 }}>
              <span style={{ fontSize: 12.5, color: grey }}>{H[tab][0]} · {SCOPE[site]}</span>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.35 }}>{H[tab][1]}</h1>
            </div>
            {hasSearch && <label style={{ display: "flex", alignItems: "center", gap: 8, height: 32, padding: "0 10px", borderRadius: 8, background: "#F1F0EC", color: grey, fontSize: 13 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input className="dv-inp" type="search" aria-label="Chercher un devis ou un client" placeholder="Client ou n° de devis" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: 160 }} /></label>}
          </div>

          {tab === "pipe" && <>
            <div style={{ overflowX: "auto" }}>
              <div className="dv-grid">
                {cols.map((c) => (
                  <div key={c.l} style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "0 4px 8px", borderBottom: `2px solid ${c.c}` }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 6, fontSize: 13 }}><span style={{ fontWeight: 500 }}>{c.l}</span><span className="n" style={{ color: grey }}>{c.n}</span></div>
                      <span className="n" style={{ fontSize: 12, color: grey }}>{c.sum}</span>
                    </div>
                    {c.items.map((d) => (
                      <button key={d.devis_id} className="dv-card" onClick={() => setSel(d.devis_id)} aria-pressed={sel === d.devis_id}
                        style={{ boxShadow: sel === d.devis_id ? "0 0 0 1.5px #18181B" : "0 0 0 .5px rgba(24,24,27,.14)" }}>
                        {d.dicte && <span style={{ fontSize: 11, color: "#2E4A63", background: "#E3ECF4", borderRadius: 5, padding: "2px 6px", alignSelf: "flex-start" }}>Dicté · {d.devis_id}</span>}
                        <span style={{ fontWeight: 500, lineHeight: 1.35 }}>{d.nom}</span>
                        <span style={{ fontSize: 12, color: grey, lineHeight: 1.35 }}>{short(d.objet)}</span>
                        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 6, marginTop: 2 }}><span className="n">{eur(d.montant_ht)}</span>
                          <span className="n" style={{ fontSize: 11.5, color: d.k === "due" && d.left <= 10 ? "#8A3018" : grey }}>{d.k === "won" || d.k === "relance" ? "" : `${d.a} j`}</span></span>
                        {d.flag && <span style={{ fontSize: 11.5, color: "#8A3018", background: "#F8E9E2", borderRadius: 5, padding: "3px 6px", alignSelf: "flex-start" }}>{d.flag}</span>}
                      </button>))}
                    {c.rest > 0 ? <button className="dv-more" onClick={() => setWide({ ...wide, [c.l]: true })}>et {c.rest} autre{c.rest > 1 ? "s" : ""}</button>
                      : wide[c.l] && c.items.length > 7 ? <button className="dv-more" onClick={() => setWide({ ...wide, [c.l]: false })}>Réduire</button>
                      : c.empty && <span style={{ fontSize: 12, color: grey, padding: "2px 4px", lineHeight: 1.45 }}>{c.empty}</span>}
                  </div>))}
              </div>
            </div>
            {lost.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 12, color: grey }}>Marqués perdus · {eur(sum(lost))} HT</span>
              {lost.map((d) => <button key={d.devis_id} className="th-btn" aria-pressed={sel === d.devis_id} onClick={() => setSel(d.devis_id)}>{d.nom}</button>)}
            </div>}
          </>}

          {(tab === "rel" || tab === "env") && <div style={{ overflow: "auto", maxHeight: 800 }}>
            <table className="th-t dv-pick">
              <thead><tr><th scope="col" style={{ width: "36%", paddingLeft: 8 }}>Client</th><th scope="col" style={{ width: "24%" }}>Objet</th><th scope="col" style={{ width: "14%", textAlign: "right" }}>Montant HT</th>
                <th scope="col" style={{ width: "13%", textAlign: "right" }}>{tab === "env" ? "Demandé" : "Envoyé"}</th><th scope="col" style={{ width: "13%", textAlign: "right" }}>{tab === "env" ? "Retard" : "Reste"}</th></tr></thead>
              <tbody>{list.map((d) => { const bg = sel === d.devis_id ? "#F1F0EC" : "transparent"; const late = d.k === "draft" ? d.a > 5 : d.left <= 10; return (
                <tr key={d.devis_id} onClick={() => setSel(d.devis_id)}>
                  <th scope="row" style={{ paddingLeft: 8, background: bg }}>
                    <Link className="dv-a" href={`/fiche?ref=${encodeURIComponent(d.client_ref)}`} onClick={(e) => e.stopPropagation()}>{d.nom}</Link>
                    <button className="dv-lnk" aria-pressed={sel === d.devis_id} onClick={() => setSel(d.devis_id)}><span style={{ fontSize: 11.5, color: d.flag ? "#8A3018" : grey }}>{d.flag ? `${d.flag} · ` : ""}{d.devis_id}{d.ville ? ` · ${d.ville}` : ""}</span></button></th>
                  <td style={{ background: bg, color: "#3F3E3A" }}>{short(d.objet)}</td>
                  <td className="n" style={{ textAlign: "right", background: bg }}>{eur(d.montant_ht)}</td>
                  <td className="n" style={{ textAlign: "right", background: bg }}>{d.a} j</td>
                  <td className="n" style={{ textAlign: "right", background: bg, color: late ? "#8A3018" : "#18181B" }}>{d.k === "draft" ? (d.a > 2 ? `+${d.a - 2} j` : "à temps") : `${Math.max(d.left, 0)} j`}</td>
                </tr>); })}</tbody>
            </table>
            {!list.length && <p style={{ margin: "24px 8px", color: grey }}>Aucun devis ne correspond.</p>}
          </div>}

          {tab === "rt" && <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 720 }}>
            {R.map(([id, t, how]) => { const on = !!J[rKey(id)]; return (
              <button key={id} className="th-row" role="switch" aria-checked={on} disabled={busy === rKey(id)} onClick={() => act(rKey(id), on ? null : "demandee")}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontWeight: 500 }}>{t}</span><span style={{ fontSize: 12.5, color: grey, lineHeight: 1.5 }}>{how}</span></span>
                <span style={{ fontSize: 12, color: on ? "#2F5C80" : grey, whiteSpace: "nowrap" }}>{on ? `Demandée le ${jm(J[rKey(id)].created_at)}` : "À confier"}</span>
                <span className="dv-sw" style={{ background: on ? "#3D6E96" : "#C9C8C2" }}><i style={{ left: on ? 14 : 2 }} /></span>
              </button>); })}
          </div>}

          {tab === "perf" && <div style={{ display: "flex", flexDirection: "column", gap: 32, maxWidth: 720 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Part de devis acceptés selon le délai d’envoi · {SCOPE[site]}</h2>
              {P.b.map((p, i) => (
                <div key={p.l} style={{ display: "flex", alignItems: "center", gap: 14 }}><span style={{ flex: "0 0 120px" }}>{p.l}</span>
                  <span style={{ flex: 1, height: 22, borderRadius: 5, background: "#F1F0EC", overflow: "hidden" }}><i style={{ display: "block", height: 22, borderRadius: 5, width: `${Math.min(100, taux(i) * 2)}%`, background: i ? "#A9C4DB" : "#3D6E96" }} /></span>
                  <span className="n" style={{ flex: "0 0 52px", textAlign: "right" }}>{pct(taux(i))}</span><span className="n" style={{ flex: "0 0 84px", textAlign: "right", fontSize: 12, color: grey }}>{int(p.n)} devis</span></div>))}
              <span style={{ fontSize: 12.5, color: grey, lineHeight: 1.5 }}>Devis conclus ou restés sans réponse depuis {MOIS[Number(data.depuis.slice(5, 7)) - 1]} {data.depuis.slice(0, 4)}, selon le nombre de jours entre la demande et l’envoi. Aucun devis n’a été accepté plus de {data.maxAccept} jours après son envoi.</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Issue des devis demandés sur 12 mois</h2>
              <table className="th-t"><thead><tr><th scope="col" style={{ width: "50%", paddingLeft: 0 }}>Issue</th><th scope="col" style={{ width: "20%", textAlign: "right" }}>Devis</th><th scope="col" style={{ width: "30%", textAlign: "right" }}>Montant HT</th></tr></thead>
                <tbody>{P.y.map((y) => <tr key={y.l}><th scope="row" style={{ paddingLeft: 0 }}>{y.l}</th><td className="n" style={{ textAlign: "right" }}>{int(y.n)}</td><td className="n" style={{ textAlign: "right" }}>{eur(y.ht)}</td></tr>)}</tbody></table>
            </div>
          </div>}
        </section>

        <aside aria-label="Suivi du devis" className="dv-side" style={{ flex: "1 1 320px", padding: "24px 22px", display: "flex", flexDirection: "column", gap: 16, boxSizing: "border-box", background: "#FAFAF8" }}>
          {q ? <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span className="n" style={{ fontSize: 11.5, color: grey }}>{q.devis_id}{q.ville ? ` · ${q.ville}` : ""}</span>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 500, lineHeight: 1.35 }}><Link className="dv-a" href={`/fiche?ref=${encodeURIComponent(q.client_ref)}`}>{q.nom}</Link></h2>
              <span style={{ color: "#3F3E3A", lineHeight: 1.45 }}>{q.objet}</span></div>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}><span className="n" style={{ fontSize: 21, fontWeight: 500 }}>{eur(q.montant_ht)} HT</span>
              <span className="dv-chip" style={{ background: STL[q.k][1], color: STL[q.k][2] }}>{STL[q.k][0]}</span></div>
            {warn && <p style={{ margin: 0, padding: "10px 12px", borderRadius: 8, background: "#F8E9E2", color: "#7A2A14", fontSize: 13, lineHeight: 1.5 }}>{warn}</p>}
            {q.dicte && q.transcript && <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={{ fontSize: 12, color: grey }}>Dictée de {q.redacteur}</span>
              <p style={{ margin: 0, padding: "10px 12px", borderRadius: 8, background: "#F1F0EC", fontSize: 12.5, lineHeight: 1.55, color: "#2B2A27", fontStyle: "italic" }}>« {q.transcript} »</p></div>}
            {writable && draftTxt !== undefined && <label style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={{ fontSize: 12, color: grey }}>{q.k === "draft" ? "Message d’accompagnement rédigé par Lise" : "Relance rédigée par Lise"} · Mistral Medium</span>
              <textarea className="dv-ta" rows={11} value={draftTxt} onChange={(e) => setTxt({ ...txt, [q.devis_id]: e.target.value })} /></label>}
            {q.k === "relance" && je?.note && <div style={{ display: "flex", flexDirection: "column", gap: 6 }}><span style={{ fontSize: 12, color: grey }}>Relance validée</span>
              <div style={{ padding: "10px 12px", borderRadius: 8, background: "#F1F0EC", fontSize: 13, lineHeight: 1.55, color: "#2B2A27", whiteSpace: "pre-wrap", maxHeight: 220, overflow: "auto" }}>{je.note}</div></div>}
            {q.k === "lost" && <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><span style={{ fontSize: 12, color: grey }}>Motif de la perte</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>{MOTIFS.map((m) => <button key={m} className={`th-btn${je?.note === m ? " p" : ""}`} aria-pressed={je?.note === m} disabled={saving} onClick={() => act(cle(q.devis_id), "perdu", m)}>{m}</button>)}</div></div>}
            {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {writable && draftTxt === undefined && <button className="th-btn p" disabled={drafting} onClick={() => rediger(q.devis_id)}>{drafting ? "Rédaction par Mistral…" : q.k === "draft" ? "Rédiger le message d’envoi" : "Rédiger la relance"}</button>}
              {writable && draftTxt !== undefined && <>
                <button className="th-btn p" disabled={saving || !draftTxt.trim()} onClick={() => act(cle(q.devis_id), q.k === "draft" ? "envoye" : "relance", draftTxt)}>{saving ? "Enregistrement…" : q.k === "draft" ? "Valider l’envoi" : "Valider la relance"}</button>
                <button className="th-btn" disabled={drafting} onClick={() => rediger(q.devis_id)}>{drafting ? "Rédaction…" : "Rédiger à nouveau"}</button></>}
              {!writable && <button className="th-btn" disabled={saving} onClick={() => act(cle(q.devis_id), null)}>{q.k === "relance" ? "Annuler la relance" : "Rouvrir le devis"}</button>}
              {open && q.k !== "draft" && <><button className="th-btn" disabled={saving} onClick={() => act(cle(q.devis_id), "gagne")}>Gagné</button>
                <button className="th-btn" disabled={saving} onClick={() => act(cle(q.devis_id), "perdu")}>Perdu</button></>}
            </div>
            <span style={{ fontSize: 12, color: grey, lineHeight: 1.5 }}>{q.k === "relance" ? "Relance inscrite au journal. Aucun e-mail n’est parti : les contacts sont fictifs."
              : q.k === "won" ? "Décision inscrite au journal. L’acompte et la planification restent à lancer."
              : q.k === "lost" ? "Le motif est conservé au journal partagé."
              : `Suivi par ${q.redacteur}.${q.email ? ` Destinataire : ${q.email}.` : ""} Valider inscrit le message au journal ; l’envoi d’e-mail est désactivé (contacts fictifs).`}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 0, borderTop: line, paddingTop: 14 }}>
              <span style={{ fontSize: 12, color: grey, marginBottom: 8 }}>Historique</span>
              {hist.map((h, i) => <div key={i} style={{ display: "flex", gap: 10, padding: "5px 0", lineHeight: 1.45 }}><span className="n" style={{ flex: "0 0 44px", fontSize: 12, color: grey }}>{h.d}</span><span>{h.t}</span></div>)}
            </div>
            <Link className="th-btn" href={`/fiche?ref=${encodeURIComponent(q.client_ref)}`} style={{ alignSelf: "flex-start" }}>Voir la fiche client</Link>
          </div> : <>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>{tab === "rt" ? "Activer une routine inscrit votre demande au journal partagé. Lise n’envoie rien seule : elle rédige à la demande et vous validez chaque message."
              : tab === "perf" ? `Ces chiffres viennent des ${int(data.total)} devis Sellsy (Paris) et EBP (Lyon).`
              : "Choisissez un devis pour voir son suivi."}</p>
            {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
          </>}
          <div style={{ marginTop: "auto", paddingTop: 14, borderTop: line, display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 26, height: 26, display: "flex", alignItems: "center", flex: "0 0 26px" }}><i style={{ width: 15, height: 15, borderRadius: "50%", background: "#6E9BC3" }} /><i style={{ width: 15, height: 15, borderRadius: "50%", background: "#A9C4DB", marginLeft: -5 }} /></span>
            <span style={{ fontSize: 12, color: grey, lineHeight: 1.45 }}>Lise prépare les relances. Rien ne part sans votre validation.</span></div>
        </aside>
      </div>
    </>
  );
}
