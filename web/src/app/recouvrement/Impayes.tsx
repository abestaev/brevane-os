"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Compte, RelanceFaite, SansCompte } from "@/lib/recouvrement";
import type { Action } from "@/lib/actions";
import { eur, int, dateFr, AUJOURDHUI } from "@/lib/fmt";
import RelanceCard from "../RelanceCard";

type Site = "ALL" | "IDF" | "LYO";
type Tab = "tri" | "sui" | "seq";
type Props = { comptes: Compte[]; orphelines: SansCompte[]; relances: RelanceFaite[]; acts: Record<string, Action>; site0: Site; ref0: string | null };
type Item = { key: string; cle?: string; c: string; s: string; n: string; act: string; mt: number | null; day: string };

const NX = ["1re relance", "2e relance", "3e relance", "Dernier rappel", "À trancher"];
const LB = ["Jamais relancé", "1 relance", "2 relances", "3 relances", "4 relances et plus"];
const STEP_BG = ["#F1F0EC", "#F6EBDC", "#F3DFC5", "#EFD0AC", "#F3D3C5"];
const SITES: [Site, string][] = [["ALL", "Consolidé"], ["IDF", "Paris"], ["LYO", "Lyon"]];
const SCOPE: Record<Site, string> = { ALL: "Paris et Lyon", IDF: "Paris", LYO: "Lyon" };
// Proposed sequence: days after the due date, step, what the e-mail does.
const SEQ: [number, string, string][] = [
  [7, "1re relance", "Courriel courtois. Demande une date de règlement."],
  [15, "2e relance", "Courriel. Demande s’il y a un désaccord sur la facture."],
  [30, "3e relance", "Courriel ferme, puis appel pour les montants les plus élevés."],
  [45, "Dernier rappel", "Courriel. Propose un échéancier avant la mise en demeure."],
];
const MAX = 60; // rows rendered per step; the search looks through every account
const line = ".5px solid rgba(24,24,27,.08)";
const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/’/g, "'");
const plus = (ymd: string, n: number) => new Date(Date.parse(ymd.slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);
const pl = (n: number, s = "s") => (n > 1 ? s : "");
const sum = (xs: Compte[]) => xs.reduce((x, a) => x + a.d, 0);

export default function Impayes({ comptes, orphelines, relances, acts, site0, ref0 }: Props) {
  const router = useRouter();
  const first = ref0 ? comptes.find((x) => x.c === ref0) : comptes.find((x) => x.st === 4 && (site0 === "ALL" || x.s === site0));
  const [site, setSite] = useState<Site>(site0);
  const [tab, setTab] = useState<Tab>("tri");
  const [step, setStep] = useState(first ? first.st : 4);
  const [sel, setSel] = useState<string | null>(first ? first.c : null);
  const [query, setQuery] = useState("");
  const [prom, setProm] = useState(false);
  const [pDate, setPDate] = useState(plus(AUJOURDHUI, 7));
  const [pNote, setPNote] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  /** Writes (or removes, with etat = null) a human decision in the shared journal, then reloads the server data. */
  async function act(cle: string, etat: string | null, note?: string) {
    setBusy(cle); setErr("");
    try {
      const res = await fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle, etat, note }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      router.refresh();
      return true;
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); return false; }
    finally { setBusy(""); }
  }

  const ok = (x: { s: string }) => site === "ALL" || x.s === site;
  const pool = comptes.filter(ok);
  const agg = [0, 1, 2, 3, 4].map((k) => { const m = pool.filter((x) => x.st === k); return { n: m.length, v: sum(m) }; });
  const tot = { n: pool.length, v: sum(pool) };
  const orph = orphelines.filter(ok).reduce((x, o) => ({ nb: x.nb + o.nb, ttc: x.ttc + o.ttc }), { nb: 0, ttc: 0 });
  const nq = norm(query.trim());
  const hits = pool.filter((x) => (nq ? norm(`${x.n} ${x.v ?? ""} ${x.c} ${x.nums}`).includes(nq) : x.st === step));
  const list = hits.slice(0, MAX);
  const a = tab === "tri" ? pool.find((x) => x.c === sel) : undefined;
  const pick = (c: string) => { setSel(c); setProm(false); setErr(""); };

  // Journal: promises (note = "YYYY-MM-DD|free text"), decisions on blocked accounts, delegated steps.
  const promOf = (c: string) => { const p = acts[`impayes:promesse:${c}`]; if (!p) return null;
    const [d, ...t] = (p.note ?? "").split("|"); return { day: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : plus(p.created_at, 8), txt: t.join("|") }; };
  const decOf = (c: string) => acts[`impayes:decision:${c}`];
  const byRef = new Map(comptes.map((x) => [x.c, x]));
  const journal: Item[] = Object.entries(acts).flatMap(([cle, v]) => {
    const [, kind, ...rest] = cle.split(":"); const c = rest.join(":"); const x = byRef.get(c); const base = { key: cle, cle, c, s: x?.s ?? "", n: x?.n ?? c, mt: x?.d ?? null };
    if (kind === "promesse") { const p = promOf(c)!; return [{ ...base, act: `Promesse de paiement${p.txt ? ` · ${p.txt}` : ""}`, day: p.day }]; }
    if (kind === "decision") return [{ ...base, act: v.etat === "mise_en_demeure" ? "Mise en demeure décidée" : "Échéancier décidé", day: plus(v.created_at, 8) }];
    return [];
  });
  const suivi: Item[] = [...journal, ...relances.map((r) => ({ key: `r${r.id}`, c: r.c, s: r.s, n: r.n, mt: byRef.get(r.c)?.d ?? null,
    act: `Relance validée le ${dateFr(r.le)} · ${r.nb} facture${pl(r.nb)}`, day: r.controle }))]
    .filter((x) => site === "ALL" || x.s === site).sort((x, y) => x.day.localeCompare(y.day));
  const relScope = relances.filter(ok);
  const seq = SEQ.map(([j, t, how], i) => { const m = pool.filter((x) => x.st === i && x.r >= j); return { i, j, t, how, on: !!acts[`impayes:seq:${i + 1}`], n: m.length, v: sum(m) }; });
  const nOn = seq.filter((r) => r.on).length;

  const head: [string, string] = tab === "tri" ? ["Relances d’impayés",
      nq ? `${int(hits.length)} compte${pl(hits.length)} échu${pl(hits.length)} pour « ${query.trim()} ».`
      : step === 4 ? `${int(agg[4].n)} comptes ont déjà reçu 4 relances ou plus. Une de plus ne suffira pas : il faut trancher.`
      : step === 0 ? `${int(agg[0].n)} comptes en retard n’ont jamais été relancés.`
      : `${int(agg[step].n)} comptes attendent leur ${["", "2e relance", "3e relance", "dernier rappel"][step]}.`]
    : tab === "sui" ? ["Promesses et relances", "Ce qui est en cours, avec la date à laquelle vérifier."]
    : ["Séquence de relance", "Quatre étapes proposées. Au-delà, la décision vous revient."];
  const tabs: [Tab, string, string, boolean][] = [["tri", "Comptes en retard", int(tot.n), false], ["sui", "Promesses et relances", int(suivi.length), false], ["seq", "Confié aux agents", `${nOn}/${SEQ.length}`, true]];
  const foot = (nq ? `Recherche dans les ${int(tot.n)} comptes échus${hits.length > MAX ? `, ${MAX} premiers résultats affichés` : ""}. `
      : list.length < agg[step].n ? `Les ${list.length} plus gros comptes sur ${int(agg[step].n)}. ` : "")
    + `Total échu : ${eur(tot.v + orph.ttc)} TTC, ${int(tot.n)} comptes`
    + (orph.nb ? `, dont ${eur(orph.ttc)} sur ${int(orph.nb)} facture${pl(orph.nb)} sans compte client rattaché.` : ".");
  const side = tab === "sui"
    ? `${int(relScope.length)} relance${pl(relScope.length)} validée${pl(relScope.length)} dans Brévane OS pour ${eur(relScope.reduce((x, r) => x + r.mt, 0))} (${SCOPE[site]}). Les promesses et les décisions que vous notez s’ajoutent ici. Rien n’est contrôlé automatiquement : la date indique quand vérifier le paiement.`
    : tab === "seq" ? "Confier une étape l’inscrit au journal partagé. Je rédige les brouillons de cette étape à partir des factures réelles ; chaque relance reste validée par vous, et aucun e-mail ne part (contacts fictifs)."
    : "Choisissez un compte pour voir ses factures et la relance préparée.";

  const pr = a ? promOf(a.c) : null, dec = a ? decOf(a.c) : undefined;
  const decide = (etat: string) => a && act(`impayes:decision:${a.c}`, dec?.etat === etat ? null : etat, `${a.n} · ${eur(a.d)} TTC`);

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Impayés" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {tabs.map(([id, label, n, blue]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setErr(""); }}>{label}
              <span className="th-cnt n" style={blue ? { background: "#E3ECF4", color: "#2E4A63" } : { background: "#F4E3CF", color: "#8A4B12" }}>{n}</span></button>))}
        </div>
        <div role="group" aria-label="Périmètre" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2", marginBottom: 5 }}>
          {SITES.map(([key, label]) => <button key={key} className={`th-seg${site === key ? " on" : ""}`} aria-pressed={site === key} onClick={() => setSite(key)}>{label}</button>)}
        </div>
      </div>

      <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
        <section className="th-sec im-sec" style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20, boxSizing: "border-box" }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 600 }}>
              <span style={{ fontSize: 12.5, color: "#686762" }}>{head[0]} · {SCOPE[site]}</span>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.35 }}>{head[1]}</h1>
            </div>
            {tab === "tri" && <label style={{ display: "flex", alignItems: "center", gap: 8, height: 32, padding: "0 10px", borderRadius: 8, background: "#F1F0EC", color: "#686762", fontSize: 13 }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input className="im-inp" type="search" aria-label="Chercher un compte ou une facture" placeholder="Client ou n° de facture" value={query} onChange={(e) => setQuery(e.target.value)} style={{ width: 160 }} /></label>}
          </div>

          {tab === "tri" && <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div role="group" aria-label="Étape de relance" className="im-steps">
              {agg.map((g, k) => { const on = step === k && !nq; return (
                <button key={k} className="im-step" aria-pressed={on} onClick={() => { setStep(k); setQuery(""); }} style={{ background: on ? "#18181B" : STEP_BG[k], color: on ? "#FCFCFA" : "#2B2A27" }}>
                  <span style={{ fontSize: 12 }}>{LB[k]}</span><span className="n" style={{ fontSize: 16, fontWeight: 500 }}>{eur(g.v)}</span>
                  <span style={{ fontSize: 12, opacity: 0.85 }}>{int(g.n)} compte{pl(g.n)}</span></button>); })}
            </div>
            <div style={{ overflow: "auto", maxHeight: 690 }}>
              <table className="th-t im-pick">
                <thead><tr><th scope="col" style={{ width: "40%", paddingLeft: 8 }}>Compte</th><th scope="col" style={{ width: "15%", textAlign: "right" }}>Échu TTC</th><th scope="col" style={{ width: "11%", textAlign: "right" }}>Factures</th>
                  <th scope="col" style={{ width: "13%", textAlign: "right" }}>Retard max.</th><th scope="col" style={{ width: "21%" }}>Prochaine étape</th></tr></thead>
                <tbody>{list.map((x) => { const bg = sel === x.c ? "#F1F0EC" : undefined, p = promOf(x.c), d = decOf(x.c); return (
                  <tr key={x.c} onClick={() => pick(x.c)}>
                    <th scope="row" style={{ paddingLeft: 8, background: bg }}><button className="im-lnk" aria-pressed={sel === x.c} onClick={() => pick(x.c)}><span style={{ fontWeight: 500 }}>{x.n}</span>
                      <span style={{ fontSize: 11.5, color: x.q ? "#2F5C80" : "#686762" }}>{x.q ? `Devis en attente · ${eur(x.q.ht)} HT` : `${x.c} · ${x.v ?? SCOPE[x.s]}`}</span></button></th>
                    <td className="n" style={{ textAlign: "right", background: bg }}>{eur(x.d)}</td><td className="n" style={{ textAlign: "right", background: bg }}>{int(x.k)}</td>
                    <td className="n" style={{ textAlign: "right", background: bg, color: x.r > 180 ? "#A8401F" : "#18181B" }}>{int(x.r)} j</td>
                    <td style={{ background: bg, color: "#3F3E3A" }}>{p ? `Promesse · ${dateFr(p.day)}` : d ? (d.etat === "mise_en_demeure" ? "Mise en demeure" : "Échéancier") : NX[x.st]}</td>
                  </tr>); })}</tbody>
              </table>
              {!list.length && <p style={{ margin: "24px 8px", color: "#686762" }}>Aucun compte ne correspond.</p>}
            </div>
            <span style={{ fontSize: 12, color: "#686762" }}>{foot}</span>
          </div>}

          {tab === "sui" && <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Relances, promesses et échéanciers en cours</h2>
            {!suivi.length ? <p style={{ margin: 0, padding: 16, borderRadius: 10, background: "#F6F5F1", color: "#3F3E3A", lineHeight: 1.55 }}>Rien pour l’instant. Les relances validées et les promesses de paiement que vous notez apparaissent ici avec leur date de contrôle.</p>
              : <div style={{ overflow: "auto" }}><table className="th-t"><thead><tr><th scope="col" style={{ width: "32%", paddingLeft: 0 }}>Compte</th><th scope="col" style={{ width: "30%" }}>Action</th><th scope="col" style={{ width: "14%", textAlign: "right" }}>Échu TTC</th>
                <th scope="col" style={{ width: "13%", textAlign: "right" }}>À contrôler</th><th scope="col" style={{ width: "11%" }}><span style={{ position: "absolute", left: -9999 }}>Annuler</span></th></tr></thead>
                <tbody>{suivi.map((m) => (<tr key={m.key}>
                  <th scope="row" style={{ paddingLeft: 0 }}>{byRef.has(m.c)
                    ? <button className="im-lnk" onClick={() => { const x = byRef.get(m.c)!; setTab("tri"); setQuery(""); setStep(x.st); pick(x.c); }}>{m.n}</button>
                    : <Link href={`/fiche?ref=${encodeURIComponent(m.c)}`} style={{ color: "inherit" }}>{m.n}</Link>}</th>
                  <td>{m.act}</td><td className="n" style={{ textAlign: "right" }}>{m.mt == null ? "plus d’échu" : eur(m.mt)}</td><td className="n" style={{ textAlign: "right" }}>{dateFr(m.day)}</td>
                  <td style={{ textAlign: "right" }}>{m.cle && <button className="th-btn" disabled={busy === m.cle} onClick={() => act(m.cle!, null)}>Annuler</button>}</td></tr>))}</tbody></table></div>}
            {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
          </div>}

          {tab === "seq" && <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 740 }}>
            {seq.map((r) => (
              <button key={r.i} className="th-row" role="switch" aria-checked={r.on} disabled={busy === `impayes:seq:${r.i + 1}`} onClick={() => act(`impayes:seq:${r.i + 1}`, r.on ? null : "confiee", `${r.t} à J+${r.j}`)}>
                <span className="n" style={{ flex: "0 0 52px", fontSize: 15, fontWeight: 500 }}>J+{r.j}</span>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontWeight: 500 }}>{r.t}</span>
                  <span style={{ fontSize: 12.5, color: "#686762", lineHeight: 1.5 }}>{r.how} {int(r.n)} compte{pl(r.n)} à cette étape aujourd’hui, pour {eur(r.v)} ({SCOPE[site]}).</span></span>
                <span style={{ fontSize: 12, color: r.on ? "#2F5C80" : "#686762" }}>{r.on ? "Confiée" : "À confier"}</span>
                <span className="im-sw" style={{ background: r.on ? "#3D6E96" : "#C9C8C2" }}><i style={{ left: r.on ? 14 : 2 }} /></span>
              </button>))}
            {err && <span style={{ fontSize: 12.5, color: "#A8401F", padding: "0 14px" }}>Erreur : {err}</span>}
          </div>}
        </section>

        <aside aria-label="Suivi du compte" className="th-oct im-side" style={{ flex: "1 1 320px", padding: "24px 22px", display: "flex", flexDirection: "column", gap: 16, boxSizing: "border-box", background: "#FAFAF8" }}>
          {a ? <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span className="n" style={{ fontSize: 11.5, color: "#686762" }}>{a.c} · {a.v ?? SCOPE[a.s]}</span>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 500, lineHeight: 1.35 }}>{a.n}</h2></div>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}><span className="n" style={{ fontSize: 21, fontWeight: 500 }}>{eur(a.d)} TTC</span>
              <span className="im-chip" style={a.st === 4 ? { background: "#F8E9E2", color: "#7A2A14" } : { background: "#F4E3CF", color: "#8A4B12" }}>{LB[a.st]}</span></div>
            {a.q && <p style={{ margin: 0, padding: "10px 12px", borderRadius: 8, background: "#E3ECF4", color: "#2E4A63", fontSize: 13, lineHeight: 1.5 }}>
              {a.q.n > 1 ? `${a.q.n} devis sont en attente de réponse pour ${eur(a.q.ht)} HT (dont ${a.q.id}).` : `Un devis de ${eur(a.q.ht)} HT est en attente de réponse (${a.q.id}).`}
              {a.com ? ` Accordez-vous avec ${a.com} : un seul appel pour les deux sujets.` : " Un seul appel pour les deux sujets."}</p>}
            <div style={{ display: "flex", flexDirection: "column" }}>
              {a.f.map(([id, ttc, retard, rel]) => (
                <div key={id} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "7px 0", borderBottom: line }}>
                  <span style={{ display: "flex", flexDirection: "column", gap: 1 }}><span className="n" style={{ fontSize: 12 }}>{id}</span>
                    <span style={{ fontSize: 11.5, color: "#686762" }}>{int(retard)} j de retard · {rel} relance{pl(rel)}</span></span><span className="n">{eur(ttc)}</span></div>))}
              {a.k > a.f.length && <span style={{ fontSize: 12, color: "#686762", paddingTop: 6 }}>et {int(a.k - a.f.length)} autre{a.k - a.f.length > 1 ? "s factures" : " facture"}</span>}
              {a.rel && <span style={{ fontSize: 12, color: "#2F5C80", paddingTop: 6 }}>Dernière relance validée dans Brévane OS le {dateFr(a.rel)}.</span>}
            </div>
            {a.st === 4 && <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div role="group" aria-label="Décision" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2" }}>
                <button className={`th-seg${dec?.etat === "echeancier" ? " on" : ""}`} aria-pressed={dec?.etat === "echeancier"} disabled={!!busy} onClick={() => decide("echeancier")} style={{ flex: 1 }}>Échéancier</button>
                <button className={`th-seg${dec?.etat === "mise_en_demeure" ? " on" : ""}`} aria-pressed={dec?.etat === "mise_en_demeure"} disabled={!!busy} onClick={() => decide("mise_en_demeure")} style={{ flex: 1 }}>Mise en demeure</button></div>
              <span style={{ fontSize: 12, color: "#686762", lineHeight: 1.45 }}>{dec ? `Décision inscrite au journal le ${dateFr(dec.created_at.slice(0, 10))}. Cliquez de nouveau pour l’annuler.`
                : "C’est à vous de trancher : votre choix est inscrit au journal partagé. Le courrier ci-dessous est la dernière relance avant mise en demeure, avec proposition d’échéancier."}</span></div>}
            {pr ? <div style={{ display: "flex", flexDirection: "column", gap: 10, alignItems: "flex-start" }}>
              <p style={{ margin: 0, padding: "10px 12px", borderRadius: 8, background: "#E4ECE2", color: "#2F4A2C", lineHeight: 1.5 }}>Promesse de paiement notée pour le {dateFr(pr.day)}{pr.txt ? ` : ${pr.txt}` : ""}. À vérifier ce jour-là dans « Promesses et relances » ; aucune relance n’est proposée d’ici là.</p>
              <button className="th-btn" disabled={!!busy} onClick={() => act(`impayes:promesse:${a.c}`, null)}>Annuler</button></div>
              : <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <span style={{ fontSize: 12, color: "#686762" }}>{NX[Math.min(a.st, 3)]} · rédigée par Octave à partir des {int(a.k)} facture{pl(a.k)} échue{pl(a.k)}</span>
                <RelanceCard key={a.c} d={{ client_ref: a.c, nom: a.n, site: a.s === "LYO" ? "Vénissieux" : "Gennevilliers", email: a.email, telephone: null, nb: a.k, du_ttc: a.d, retard_max: a.r, relances: 0, relances_max: a.st, recent: false }}
                  cta={a.st === 4 ? "Rédiger la dernière relance" : "Rédiger la relance"} note="Brouillon modifiable ; le ton suit le retard et les relances déjà faites." />
                {prom ? <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#686762" }}>Date de paiement promise</span>
                    <input className="im-field" type="date" min={AUJOURDHUI} value={pDate} onChange={(e) => setPDate(e.target.value)} /></label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#686762" }}>Note (facultatif)</span>
                    <input className="im-field" maxLength={200} placeholder="Qui a promis, par quel canal" value={pNote} onChange={(e) => setPNote(e.target.value)} /></label>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    <button className="th-btn p" disabled={!pDate || !!busy} onClick={async () => { if (await act(`impayes:promesse:${a.c}`, "promesse", `${pDate}|${pNote.trim()}`)) { setProm(false); setPNote(""); } }}>{busy ? "Enregistrement…" : "Enregistrer la promesse"}</button>
                    <button className="th-btn" onClick={() => setProm(false)}>Fermer</button></div>
                </div> : <button className="th-btn" style={{ alignSelf: "flex-start" }} onClick={() => setProm(true)}>Noter une promesse</button>}
              </div>}
            {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
            <Link className="th-btn" href={`/fiche?ref=${encodeURIComponent(a.c)}`} style={{ alignSelf: "flex-start" }}>Voir la fiche client</Link>
          </div> : <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>{side}</p>}
          <div style={{ marginTop: "auto", paddingTop: 14, borderTop: ".5px solid rgba(24,24,27,.1)", display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ width: 26, height: 26, flex: "0 0 26px", borderRadius: "50%", background: "conic-gradient(from 210deg,#6E9BC3,#ECEBE6,#D4862F,#6E9BC3)", display: "flex", alignItems: "center", justifyContent: "center" }}><i style={{ width: 9, height: 9, borderRadius: "50%", background: "#18181B" }} /></span>
            <span style={{ fontSize: 12, color: "#686762", lineHeight: 1.45 }}>Octave prépare les relances. Rien ne part sans votre validation.</span></div>
        </aside>
      </div>
    </>
  );
}
