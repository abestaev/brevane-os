"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { MessagesData, Msg, Cat } from "@/lib/messages";
import { int, dateFr } from "@/lib/fmt";

type Tab = "dec" | "val" | "rt" | "box";
type Dec = { cle: string; kind: "parti" | "devis" | "sans48"; n: number; msgs: Msg[] };
type Props = { d: MessagesData; dec: Dec[]; cats: Record<Cat, { label: string; pour: string; regle: string }> };

const line = ".5px solid rgba(24,24,27,.1)";
const jm = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
const s = (n: number) => (n > 1 ? "s" : "");
const bal = (b: string) => b.split("@")[0] + "@";
const extrait = (t: string, n = 160) => { const x = t.trim().replace(/\s+/g, " "); return x.length > n ? x.slice(0, n) + "…" : x; };

async function journal(cle: string, etat: string | null, note?: string) {
  const res = await fetch("/api/action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cle, etat, note }) });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || res.statusText);
}

function Qui({ m }: { m: Msg }) {
  return m.client_ref
    ? <Link href={`/fiche?ref=${encodeURIComponent(m.client_ref)}`} style={{ color: "#2E4A63", textDecoration: "underline", textUnderlineOffset: 2 }}>{m.client_nom ?? m.client_ref}</Link>
    : <span>{m.de.split("@")[1]}</span>;
}

/** One received e-mail; Mistral drafts the reply on demand, validation is written to the shared journal. No e-mail is sent. */
function Reponse({ m, valide, kind }: { m: Msg; valide?: { note: string | null; created_at: string }; kind: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const cle = `messages:val:${m.id}`;

  async function run(what: "brouillon" | "valider" | "annuler") {
    setBusy(what); setErr("");
    try {
      if (what === "brouillon") {
        const res = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: m.id }) });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || res.statusText);
        setMsg(j.message); setOpen(true);
      } else {
        await journal(cle, what === "valider" ? "valide" : null, what === "valider" ? msg : undefined);
        setOpen(false); router.refresh();
      }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(""); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 18, borderRadius: 12, boxShadow: "0 0 0 .5px rgba(24,24,27,.12)" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", opacity: valide ? 0.55 : 1 }}>
        <span style={{ fontSize: 12, color: "#71706B", flex: "0 0 auto" }}>Réponse · {bal(m.boite)}</span>
        <span style={{ flex: 1, fontWeight: 500, minWidth: 160 }}>{m.objet || "(sans objet)"}</span>
        <span className="n" style={{ fontSize: 12, color: "#71706B" }}>reçu le {jm(m.date)}</span></div>
      <div style={{ padding: "12px 14px", borderRadius: 8, background: "#F6F5F1", fontSize: 13, lineHeight: 1.6, color: "#2B2A27", whiteSpace: "pre-line", opacity: valide ? 0.55 : 1 }}>
        <span style={{ fontSize: 12, color: "#71706B" }}>{kind} · de {m.de}{m.client_ref && <> · <Qui m={m} /></>}</span>{"\n"}{m.corps.trim()}</div>
      {valide?.note && <div style={{ padding: "12px 14px", borderRadius: 8, boxShadow: "0 0 0 .5px rgba(61,110,150,.35)", fontSize: 13, lineHeight: 1.6, color: "#2B2A27", whiteSpace: "pre-line" }}>
        <span style={{ fontSize: 12, color: "#3D6E96" }}>Réponse validée le {dateFr(valide.created_at)}</span>{"\n"}{valide.note}</div>}
      {open && !valide && <textarea className="th-draft" rows={9} value={msg} onChange={(e) => setMsg(e.target.value)} aria-label={`Brouillon de réponse à ${m.de}`} />}
      {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {valide ? <button className="th-btn" disabled={!!busy} onClick={() => run("annuler")}>{busy ? "Annulation…" : "Validé · annuler"}</button>
          : open ? <>
            <button className="th-btn p" disabled={!!busy || !msg.trim()} onClick={() => run("valider")}>{busy === "valider" ? "Enregistrement…" : "Valider"}</button>
            <button className="th-btn" disabled={!!busy} onClick={() => run("brouillon")}>{busy === "brouillon" ? "Rédaction par Mistral…" : "Rédiger à nouveau"}</button>
            <button className="th-btn" onClick={() => setOpen(false)}>Fermer</button>
          </> : <button className="th-btn p" disabled={!!busy} onClick={() => run("brouillon")}>{busy ? "Rédaction par Mistral…" : "Rédiger la réponse"}</button>}
        <span style={{ fontSize: 12, color: "#71706B" }}>{valide ? "Inscrite au journal. Aucun e-mail n’est envoyé (contacts fictifs)."
          : open ? "Brouillon modifiable. Valider l’inscrit au journal ; l’envoi d’e-mail est désactivé (contacts fictifs)."
          : "Mistral Medium rédige à partir de ce message, du contrat et du planning du client."}</span>
      </div>
    </div>
  );
}

export default function Messages({ d, dec, cats }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("dec");
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const j = d.journal;
  const go = (t: Tab) => { setTab(t); setSel(null); setErr(""); };
  const nCat = (c: Cat) => d.parCat.find((x) => x.cat === c)?.n ?? 0;
  const periode = `du ${jm(d.du)} au ${jm(d.au)}`;
  const recus15 = d.recents.length, pannes = nCat("panne"), attente = nCat("relance_piece") + nCat("relance_heure"), litiges = nCat("facture");
  const pannesSansRep = d.recents.filter((m) => m.cat === "panne" && m.sans_reponse).length;
  const n48 = d.sans48.reduce((a, x) => a + x.n, 0);

  async function bascule(cle: string, etat: string | null) {
    setBusy(cle); setErr("");
    try { await journal(cle, etat); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(""); }
  }

  const routines = [
    { id: "tri", t: "Trier les messages entrants", scope: `${int(d.stats.total)} courriels lus depuis le ${dateFr(d.stats.debut)}`,
      how: "Classer chaque courriel reçu par des règles lisibles sur l’objet et le corps (panne, devis, relance, litige) et proposer l’agent concerné. Les règles sont affichées dans l’onglet Boîtes.",
      why: `${int(recus15 - pannes)} des ${int(recus15)} messages reçus ${periode} ne sont pas de nouvelles pannes : relances, litiges et devis arrivent dans les mêmes boîtes.`, src: "courriels" },
    { id: "ack", t: "Accuser réception des pannes", scope: `${int(pannes)} panne${s(pannes)} signalée${s(pannes)} ${periode}`,
      how: "Répondre au client dès la réception avec le passage planifié s’il existe, sinon avec un délai de rappel.",
      why: `${int(pannesSansRep)} de ces ${int(pannes)} demandes n’ont reçu aucune réponse écrite de Brévane dans le fil.`, src: "courriels · planif" },
    { id: "ou", t: "Répondre « où en est le technicien ? »", scope: `${int(attente)} relance${s(attente)} d’attente ${periode}`,
      how: "Donner la date et le créneau prévus à partir du planning, et dire si une pièce est attendue.",
      why: `${int(nCat("relance_piece"))} relance${s(nCat("relance_piece"))} portent sur une pièce ou un retour du technicien, ${int(nCat("relance_heure"))} sur l’heure de passage.`, src: "courriels · planif" },
    { id: "lit", t: "Transmettre les litiges de facture à Octave", scope: `${int(litiges)} facture${s(litiges)} contestée${s(litiges)} ${periode}`,
      how: "Rapprocher la facture citée du contrat du client et préparer une réponse d’attente ; l’avoir éventuel reste décidé côté Finance.",
      why: "Les clients contestent surtout des déplacements ou de la main-d’œuvre facturés alors qu’ils se disent sous contrat.", src: "courriels · factures · contrats" },
  ];
  const on = (id: string) => !!j[`messages:rt:${id}`];
  const cur = tab === "rt" ? routines.find((r) => r.id === sel) : undefined;
  const nDec = dec.filter((x) => !j[x.cle]).length, nVal = d.aValider.filter((m) => !j[`messages:val:${m.id}`]).length, nAct = nDec + nVal;
  const nOn = routines.filter((r) => on(r.id)).length;
  const nDone = Object.keys(j).filter((k) => k.startsWith("messages:dec:") || k.startsWith("messages:val:")).length;

  const heads: Record<string, [string, string]> = {
    dec: ["À décider", nDec > 0 ? `${nDec} sujet${s(nDec)} relevé${s(nDec)} dans les boîtes demande${nDec > 1 ? "nt" : ""} quelqu’un au téléphone.` : "Rien à décider : chaque signal a été marqué comme traité."],
    val: ["À valider", "Elie rédige ces réponses à la demande, à partir du message reçu. Elles sont inscrites au journal quand vous les validez."],
    rt: ["Confié aux agents", "Ce qu’Elie fera seul, une fois que vous le lui confiez."],
  };
  const actTabs: [Tab, string, string, boolean][] = [["dec", "À décider", String(nDec), nDec > 0], ["val", "À valider", String(nVal), nVal > 0], ["rt", "Confié aux agents", `${nOn}/${routines.length}`, false]];
  const kpi: [string, string, string, string][] = [
    ["Pannes signalées", int(pannes), periode, "#18181B"],
    ["Relances d’attente", int(attente), "pièce, retour ou heure", "#A35A14"],
    ["Messages reçus", int(recus15), `${periode} · ${int(d.stats.boites)} boîtes`, "#18181B"],
    ["Fils sans réponse > 48 h", int(n48), `sur ${int(d.stats.fils)} fils depuis le ${jm(d.stats.debut)}`, "#A8401F"],
  ];
  const decTxt = (x: Dec) => x.kind === "parti" ? { c: "#A8401F", src: "courriels · " + [...new Set(x.msgs.map((m) => bal(m.boite)))].join(" · "),
      t: `${int(x.n)} client${s(x.n)} ${x.n > 1 ? "ont" : "a"} appelé un autre dépanneur`, q: "Les rappeler, et qui s’en charge ?" }
    : x.kind === "devis" ? { c: "#C86F36", src: "courriels · " + [...new Set(x.msgs.map((m) => bal(m.boite)))].join(" · "),
      t: `${int(x.n)} demande${s(x.n)} de devis menace${x.n > 1 ? "nt" : ""} de partir`, q: "Qui chiffre en priorité ?" }
    : { c: "#C86F36", src: "courriels · fils dont le dernier message vient du client",
      t: `${int(x.n)} fils clients sans réponse écrite depuis plus de 48 h`, q: "" };

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Messages" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {actTabs.map(([id, label, n, hot]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => go(id)}>{label}
              <span className="th-cnt n" style={id === "rt" ? { background: "#E3ECF4", color: "#2E4A63" } : { background: hot ? "#F4E3CF" : "#EFEEEA", color: hot ? "#8A4B12" : "#71706B" }}>{n}</span></button>))}
          <span style={{ width: 1, height: 18, background: "rgba(24,24,27,.14)", margin: "0 10px 10px" }} aria-hidden="true" />
          <button className={`th-tab${tab === "box" ? " on" : ""}`} role="tab" aria-selected={tab === "box"} onClick={() => go("box")}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></svg>Boîtes</button>
        </div>
        <span style={{ fontSize: 12, color: "#71706B", marginBottom: 12 }}>Boîtes communes aux deux agences</span>
      </div>

      <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
        <section className="th-sec" style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 28, boxSizing: "border-box" }}>
          {tab !== "box" && <div style={{ display: "flex", flexDirection: "column", gap: 6, maxWidth: 680 }}>
            <span style={{ fontSize: 12.5, color: "#71706B" }}>{heads[tab][0]} · Toutes les boîtes</span>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 500, letterSpacing: "-0.02em", lineHeight: 1.35 }}>{heads[tab][1]}</h1>
          </div>}
          {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}

          {tab === "dec" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {dec.map((x) => { const t = decTxt(x), fait = !!j[x.cle]; return (
              <div key={x.cle} style={{ display: "flex", flexDirection: "column", gap: 12, padding: 18, borderRadius: 12, background: "#F6F5F1", opacity: fait ? 0.45 : 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: t.c, flex: "0 0 8px" }} />
                  <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>{t.t}</span><span className="n" style={{ fontSize: 15 }}>{int(x.n)}</span></div>
                {x.kind === "sans48"
                  ? <p style={{ margin: "0 0 0 20px", lineHeight: 1.55, color: "#3F3E3A" }}>Dans ces fils, le dernier message vient du client et aucune adresse Brévane n’a répondu ensuite :{" "}
                    {d.sans48.map((c) => `${int(c.n)} en « ${cats[c.cat].label} »`).join(", ")}. Compté sur les {int(d.stats.fils)} fils chargés depuis le {dateFr(d.stats.debut)}. Qui reprend les plus anciens ?</p>
                  : <div style={{ margin: "0 0 0 20px", display: "flex", flexDirection: "column", gap: 6, lineHeight: 1.55, color: "#3F3E3A" }}>
                    {x.msgs.map((m) => <span key={m.id}><span className="n" style={{ fontSize: 12, color: "#71706B" }}>{jm(m.date)} · {bal(m.boite)}</span> <Qui m={m} /> : « {extrait(m.corps)} »</span>)}
                    <span>{t.q}</span></div>}
                <div style={{ marginLeft: 20, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className={`th-btn${fait ? "" : " p"}`} disabled={busy === x.cle} onClick={() => bascule(x.cle, fait ? null : "traite")}>{fait ? "Traité · annuler" : "Marquer comme traité"}</button>
                  {x.kind === "sans48" && <button className="th-btn" onClick={() => go("val")}>Voir les réponses à valider</button>}
                  <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{t.src}</span></div>
              </div>); })}
          </div>}

          {tab === "val" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {d.aValider.map((m) => <Reponse key={m.id} m={m} kind={cats[m.cat].label} valide={j[`messages:val:${m.id}`]} />)}
            {d.aValider.length === 0 && <span style={{ color: "#71706B" }}>Aucun message client sans réponse {periode}.</span>}
            {d.autresSansReponse > 0 && <span style={{ fontSize: 12.5, color: "#71706B" }}>{int(d.autresSansReponse)} autre{s(d.autresSansReponse)} message{s(d.autresSansReponse)} reçu{s(d.autresSansReponse)} {periode} {d.autresSansReponse > 1 ? "restent" : "reste"} sans réponse écrite ; Elie présente d’abord les litiges, les réclamations et les relances.</span>}
          </div>}

          {tab === "rt" && <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 720 }}>
            {routines.map((r) => (
              <button key={r.id} className="th-row" aria-pressed={sel === r.id} onClick={() => setSel(sel === r.id ? null : r.id)} style={{ background: sel === r.id ? "#F1F0EC" : undefined }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontWeight: 500 }}>{r.t}</span><span style={{ fontSize: 12.5, color: "#71706B" }}>{r.scope}</span></span>
                <span style={{ fontSize: 12, color: on(r.id) ? "#3D6E96" : "#A3A29C" }}>{on(r.id) ? "Confiée" : "À confier"}</span>
                <span style={{ width: 30, height: 18, borderRadius: 9, position: "relative", flex: "0 0 30px", background: on(r.id) ? "#3D6E96" : "#DAD9D4" }}>
                  <i style={{ position: "absolute", top: 2, left: on(r.id) ? 14 : 2, width: 14, height: 14, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 2px rgba(0,0,0,.2)" }} /></span>
              </button>))}
          </div>}

          {tab === "box" && <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
            <div style={{ display: "flex", flexWrap: "wrap", rowGap: 18 }}>
              {kpi.map(([l, v, sub, c]) => (
                <div key={l} style={{ flex: "1 1 140px", padding: "0 20px 0 0", marginRight: 20, borderRight: line, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 12, color: "#71706B" }}>{l}</span><span className="n" style={{ fontSize: 21, fontWeight: 500, color: c }}>{v}</span><span style={{ fontSize: 11.5, color: "#A3A29C" }}>{sub}</span></div>))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}><h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Messages reçus {periode}</h2>
                <span style={{ fontSize: 12, color: "#71706B" }}>classés par règles sur l’objet et le corps, la première qui s’applique</span></div>
              <table className="th-t"><thead><tr><th scope="col" style={{ width: "50%", paddingLeft: 0 }}>Catégorie</th><th scope="col" style={{ width: "16%", textAlign: "right" }}>Messages</th><th scope="col" style={{ width: "34%" }}>Proposé pour</th></tr></thead>
                <tbody>{d.parCat.map((r) => (<tr key={r.cat}><th scope="row" style={{ paddingLeft: 0, whiteSpace: "normal", height: 48 }}>{cats[r.cat].label}
                  <span style={{ display: "block", fontSize: 11.5, color: "#A3A29C" }}>{cats[r.cat].regle}</span></th>
                  <td className="n" style={{ textAlign: "right" }}>{int(r.n)}</td><td style={{ whiteSpace: "normal" }}>{cats[r.cat].pour}</td></tr>))}</tbody>
                <tfoot><tr><th scope="row" style={{ paddingLeft: 0, fontWeight: 500 }}>Total</th><td className="n" style={{ textAlign: "right", fontWeight: 500 }}>{int(recus15)}</td><td /></tr></tfoot></table>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 620 }}>
              <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Volume par boîte depuis le {dateFr(d.stats.debut)}</h2>
              <table className="th-t"><thead><tr><th scope="col" style={{ width: "40%", paddingLeft: 0 }}>Boîte</th><th scope="col" style={{ width: "20%", textAlign: "right" }}>Reçus</th><th scope="col" style={{ width: "20%", textAlign: "right" }}>Dont {periode}</th><th scope="col" style={{ width: "20%", textAlign: "right" }}>Envoyés</th></tr></thead>
                <tbody>{d.boites.map((b) => (<tr key={b.boite}><th scope="row" style={{ paddingLeft: 0 }}>{b.boite}</th><td className="n" style={{ textAlign: "right" }}>{int(b.recus)}</td>
                  <td className="n" style={{ textAlign: "right" }}>{int(b.recus15)}</td><td className="n" style={{ textAlign: "right" }}>{int(b.envoyes)}</td></tr>))}</tbody></table>
            </div>
          </div>}
        </section>

        <aside aria-label="Elie" className="th-oct" style={{ flex: "1 1 320px", padding: "28px 26px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box", background: "#FAFAF8" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: "#F1F0EC", boxShadow: "0 0 0 .5px rgba(24,24,27,.1)", display: "flex", alignItems: "center", justifyContent: "center" }}><i style={{ width: 16, height: 10, borderRadius: 5, background: "#C8A76B" }} /></span>
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontWeight: 500 }}>Elie</span><span style={{ fontSize: 12, color: "#71706B" }}>Messages · lit et trie les boîtes</span></div>
          </div>
          {cur ? <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.35 }}>{cur.t}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Ce que je ferai</span><span style={{ lineHeight: 1.55 }}>{cur.how}</span></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Pourquoi</span><span style={{ lineHeight: 1.55, color: "#3F3E3A" }}>{cur.why}</span></div>
            <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{cur.src}</span>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="th-btn p" disabled={busy === `messages:rt:${cur.id}`} onClick={() => bascule(`messages:rt:${cur.id}`, on(cur.id) ? null : "confie")}>{on(cur.id) ? "Reprendre la main" : "Confier à Elie"}</button>
              <button className="th-btn" onClick={() => setSel(null)}>Fermer</button></div>
            <span style={{ fontSize: 12, color: "#71706B", lineHeight: 1.5 }}>{on(cur.id) ? `Votre accord est inscrit au journal depuis le ${dateFr(j[`messages:rt:${cur.id}`].created_at)}. ` : ""}
              Aujourd’hui je classe et je rédige à la demande : aucun message ne part seul, et je vous montre toujours le brouillon avant.</span>
          </div> : <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>{tab === "box"
              ? "Vous êtes dans les données. Le volume des boîtes est consultable ici ; ce qui demande une réponse reste dans les onglets de gauche."
              : `Je lis ${d.boites.map((b) => bal(b.boite)).join(", ")} : ${int(d.stats.total)} courriels depuis le ${dateFr(d.stats.debut)}, dont ${int(d.stats.entrants)} reçus. Je classe chaque message et je prépare la réponse quand vous la demandez. Rien ne part sans votre validation.`}</p>
            {tab === "box" && <button className="th-btn p" onClick={() => go("dec")} style={{ alignSelf: "flex-start" }}>Revenir à ce qui vous attend · {nAct}</button>}
          </div>}
          <div style={{ marginTop: "auto", paddingTop: 16, borderTop: line, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, color: "#71706B" }}>Traité avec Elie</span><span className="n" style={{ fontSize: 20 }}>{int(nDone)}</span>
            <span style={{ fontSize: 12, color: "#A3A29C" }}>Compté à partir de vos décisions et validations au journal.</span></div>
        </aside>
      </div>
    </>
  );
}
