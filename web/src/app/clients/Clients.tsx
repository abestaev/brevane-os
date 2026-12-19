"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { ClientsListe, Compte, VueKey, SiteKey } from "@/lib/clients-liste";
import type { Action } from "@/lib/actions";
import { eur, int } from "@/lib/fmt";

type Props = { data: ClientsListe; journal: Record<string, Action>; valides: { proposition: number; renouvellement: number } };

const AV = ["#5E7F9C", "#8C7A5B", "#6F8C6B", "#8A6E8F", "#9C6B4E", "#5B6E7A", "#7A8C9E", "#9A8455"];
const ACT: VueKey[] = ["propositions", "renouvellements"];
const DATA: VueKey[] = ["grands", "lyon", "tous"];
const LABEL: Record<VueKey, string> = {
  propositions: "Propositions à valider", renouvellements: "Renouvellements à valider",
  grands: "Grands comptes", lyon: "Lyon · sans contrat", tous: "Tous les comptes",
};
const SITES: [SiteKey, string][] = [["ALL", "Consolidé"], ["IDF", "Paris"], ["LYO", "Lyon"]];
const SITE_LABEL: Record<SiteKey, string> = { ALL: "Paris et Lyon", IDF: "Paris", LYO: "Lyon" };

const ini = (n: string) => (n.replace(/^(Cuisine centrale|Hôtels?|Les?|La|L[’']|Restaurant d[’']entreprise|Resto[’'])\s*/i, "").charAt(0) || n.charAt(0) || "?").toUpperCase();
const jour = (s: string | null | undefined) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : "—");
const seg = (s: string | null) => (!s ? "—" : s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);
const agence = (site: string) => (site === "Vénissieux" ? "Lyon" : "Paris");
const contrat = (r: Compte) => (!r.contrat_id ? "Aucun contrat" : `${r.formule} ${r.statut === "échu non renouvelé" ? "échu" : r.statut}`);
const pl = (n: number, mot: string) => `${int(n)} ${mot}${n > 1 ? "s" : ""}`;
const cle = (r: Compte) => (r.action ? `clients:${r.action}:${r.client_ref}` : null);

function href(p: { vue: VueKey; site: SiteKey; page?: number; q?: string }) {
  const u = new URLSearchParams();
  if (p.vue !== "propositions") u.set("vue", p.vue);
  if (p.site !== "ALL" && p.vue !== "lyon") u.set("site", p.site);
  if (p.q) u.set("q", p.q);
  if (p.page && p.page > 1) u.set("page", String(p.page));
  const s = u.toString();
  return s ? `/clients?${s}` : "/clients";
}

export default function Clients({ data, journal, valides }: Props) {
  const router = useRouter();
  const { vue, site, rows, counts } = data;
  const [sel, setSel] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const up = vue === "propositions", lp = vue === "renouvellements", isAct = up || lp;
  const s: Compte | undefined = rows[Math.min(sel, rows.length - 1)];
  const sk = s ? cle(s) : null, done = sk ? journal[sk] : undefined;
  const nVal = up ? valides.proposition : valides.renouvellement;

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || res.statusText);
    return j;
  };
  // Lise = a real Mistral call built server-side from this account's rows.
  async function rediger(r: Compte) {
    setBusy(r.client_ref); setErr("");
    try { const j = await post("/api/clients-liste", { client_ref: r.client_ref }); setDrafts((d) => ({ ...d, [r.client_ref]: j.message })); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(""); }
  }
  // Validating writes the draft to the shared journal; cancelling removes it and puts the text back in the editor.
  async function journaliser(r: Compte, k: string, valider: boolean) {
    setBusy(r.client_ref); setErr("");
    try {
      if (valider) await post("/api/action", { cle: k, etat: "valide", note: drafts[r.client_ref] });
      else { const note = journal[k]?.note; await post("/api/action", { cle: k, etat: null }); if (note) setDrafts((d) => ({ ...d, [r.client_ref]: note })); }
      router.refresh();
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(""); }
  }

  const head = up ? { h2: "Segment", h4: "Interventions 12 m HT", h5: "Confort au tarif" }
    : lp ? { h2: "Formule", h4: "Prix annuel HT", h5: "Fin" }
    : { h2: "Contrat", h4: "Suivi par", h5: "Échu TTC" };
  const al = isAct ? "right" : "left";
  const chips = [
    `Agence : ${vue === "lyon" ? "Lyon" : SITE_LABEL[site]}`,
    ...(up ? ["Contrat : aucun", "Pannes 12 m ≥ 3"] : lp ? ["Statut : échu non renouvelé"] : vue === "grands" ? ["Suivi : responsable grands comptes"] : vue === "lyon" ? ["Contrat actif : aucun"] : []),
    ...(data.q ? [`Recherche : ${data.q}`] : []),
  ];
  const note = up ? `${pl(nVal, "proposition")} validée${nVal > 1 ? "s" : ""} au journal · ${pl(data.total, "compte")} dans cette vue, tri par montant facturé`
    : lp ? `${pl(nVal, "renouvellement")} validé${nVal > 1 ? "s" : ""} au journal · ${pl(data.total, "contrat")} dans cette vue, du plus récent au plus ancien`
    : `${pl(data.total, "compte")} sur ${int(counts.tous)} (Sellsy + EBP)`;
  const lise = up ? "Ces comptes n’ont pas de contrat et ont eu au moins trois pannes en douze mois. Je rédige à la demande une proposition Confort pour chacun, au tarif 2026 et selon son nombre d’équipements. Rien ne part sans votre validation."
    : lp ? "Ces contrats sont arrivés à échéance sans être renouvelés. Je rédige à la demande un courrier de renouvellement pour chacun, au tarif 2026 de sa formule. Rien ne part sans votre validation."
    : "Vue données : les fiches telles qu’elles sont en base, sans rien à valider ici. Les comptes qui appellent une proposition ou un renouvellement sont dans les deux onglets d’action.";

  const statut = (r: Compte): [string, string] => {
    const k = cle(r);
    if (!k) return ["—", "#A3A29C"];
    if (journal[k]) return ["Validé", "#3D6E96"];
    if (drafts[r.client_ref]) return ["Brouillon prêt", "#71706B"];
    return [isAct ? "À rédiger" : r.action === "proposition" ? "Proposition possible" : "Renouvellement possible", "#71706B"];
  };
  const attrs: [string, string][] = !s ? [] : up ? [
    ["Segment", seg(s.segment)], ["Ville", s.ville ?? "—"], ["Agence", agence(s.site)], ["Commercial", s.commercial ?? "—"], ["Équipements", int(s.nb_eq)],
    ["Contrat", "Aucun"], ["Pannes 12 m", int(s.pannes)], ["Interventions 12 m", `${int(s.nb_interv)} · ${eur(s.fact_interv)} HT`], ["Confort 2026", s.tarif != null ? `${eur(s.tarif)} HT/an` : "Parc à confirmer"],
  ] : lp ? [
    ["Ancienne formule", s.formule ?? "—"], ["Prix annuel HT", eur(s.prix_annuel_ht)], ["Fin du contrat", jour(s.date_fin)], ["Reconduction", s.reconduction ?? "—"],
    ["Équipements", int(s.nb_eq_contrat ?? s.nb_eq)], ["Pannes 12 m", int(s.pannes)], ["Tarif 2026", s.tarif != null ? `${eur(s.tarif)} HT/an` : "—"], ["Suivi", s.commercial ?? "—"],
  ] : [
    ["Contrat", contrat(s)], ["Segment", seg(s.segment)], ["Ville", s.ville ?? "—"], ["Agence", `${agence(s.site)}${s.source ? ` · ${s.source}` : ""}`], ["Suivi", s.commercial ?? "—"],
    ["Équipements", int(s.nb_eq)], ["Pannes 12 m", int(s.pannes)], ["Échu TTC", s.echu > 0 ? `${eur(s.echu)} · ${pl(s.nb_echu, "facture")}` : "Rien d’échu"],
  ];
  const draft = s ? drafts[s.client_ref] : undefined;
  const occupe = !!s && busy === s.client_ref;

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <nav aria-label="Vues enregistrées" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {ACT.map((v) => (
            <Link key={v} className={`th-tab cl-a${vue === v ? " on" : ""}`} aria-current={vue === v ? "page" : undefined} href={href({ vue: v, site })}>{LABEL[v]}
              <span className="th-cnt n" style={{ background: "#E3ECF4", color: "#2E4A63" }}>{int(counts[v])}</span></Link>))}
          <span style={{ width: 1, height: 18, background: "rgba(24,24,27,.14)", margin: "0 10px 10px" }} aria-hidden="true" />
          {DATA.map((v) => (
            <Link key={v} className={`th-tab cl-a${vue === v ? " on" : ""}`} aria-current={vue === v ? "page" : undefined} href={href({ vue: v, site })}>{LABEL[v]}
              <span className="n" style={{ fontSize: 11.5, color: "#A3A29C" }}>{int(counts[v])}</span></Link>))}
        </nav>
        {vue !== "lyon" && <div role="group" aria-label="Périmètre" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 8, background: "#E8E7E2", marginBottom: 5 }}>
          {SITES.map(([key, label]) => <Link key={key} className={`th-seg cl-seg${site === key ? " on" : ""}`} aria-current={site === key ? "true" : undefined} href={href({ vue, site: key, q: data.q })}>{label}</Link>)}
        </div>}
      </div>

      <div className="th-paper" style={{ display: "flex", flexWrap: "wrap", overflow: "hidden" }}>
        <section style={{ flex: "999 1 600px", minWidth: 0, display: "flex", flexDirection: "column", boxSizing: "border-box" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "14px 20px", borderBottom: ".5px solid rgba(24,24,27,.08)" }}>
            {chips.map((c) => <span key={c} className="cl-chip">{c}</span>)}
            <form action="/clients" method="get" role="search" style={{ display: "flex", gap: 6, alignItems: "center", marginLeft: "auto" }}>
              {vue !== "propositions" && <input type="hidden" name="vue" value={vue} />}
              {site !== "ALL" && vue !== "lyon" && <input type="hidden" name="site" value={site} />}
              <input className="cl-q" type="search" name="q" defaultValue={data.q} placeholder="Nom, ville ou référence" aria-label="Chercher dans cette vue" />
              <button className="th-btn" type="submit">Chercher</button>
              {data.q && <Link className="th-btn" href={href({ vue, site })}>Effacer</Link>}
            </form>
            <span style={{ flex: "1 1 100%", fontSize: 12, color: "#71706B" }}>{note}</span>
          </div>
          <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "14px 20px", background: "#F7F9FB", borderBottom: ".5px solid rgba(24,24,27,.06)" }}>
            <span style={{ width: 22, height: 22, flex: "0 0 22px", display: "flex", alignItems: "center" }} aria-hidden="true"><i style={{ width: 14, height: 14, borderRadius: "50%", background: "#6E9BC3" }} /><i style={{ width: 14, height: 14, borderRadius: "50%", background: "#A9C4DB", marginLeft: -6 }} /></span>
            <span style={{ fontSize: 13, color: "#2E4A63", lineHeight: 1.5 }}><strong style={{ fontWeight: 500 }}>Lise · </strong>{lise}</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table className="cl-t">
              <thead><tr><th scope="col" style={{ width: "34%" }}>Client</th><th scope="col" style={{ width: "16%" }}>{head.h2}</th><th scope="col" style={{ width: "12%", textAlign: "right" }}>Pannes 12 m</th>
                <th scope="col" style={{ width: "14%", textAlign: al }}>{head.h4}</th><th scope="col" style={{ width: "12%", textAlign: "right" }}>{head.h5}</th><th scope="col" style={{ width: "12%" }}>Lise</th></tr></thead>
              <tbody>
                {rows.map((r, i) => { const [ls, lc] = statut(r); return (
                  <tr key={r.client_ref} className={s && r.client_ref === s.client_ref ? "on" : undefined} tabIndex={0}
                    onClick={() => { setSel(i); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) { setSel(i); setErr(""); } }}>
                    <th scope="row"><span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ width: 22, height: 22, flex: "0 0 22px", borderRadius: 6, background: AV[i % 8], color: "#fff", fontSize: 11, fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true">{ini(r.nom)}</span>
                      <span style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0 }}>
                        <Link className="cl-nom" href={`/fiche?ref=${encodeURIComponent(r.client_ref)}`} onClick={(e) => e.stopPropagation()}>{r.nom}</Link>
                        <span style={{ fontSize: 11.5, color: "#71706B" }}>{lp ? `Échu le ${jour(r.date_fin)} · ` : ""}{r.ville ?? "—"}{site === "ALL" && vue !== "lyon" ? ` · ${agence(r.site)}` : ""}</span></span></span></th>
                    <td><span className="cl-chip" style={{ height: 22 }}>{up ? seg(r.segment) : lp ? r.formule ?? "—" : contrat(r)}</span></td>
                    <td className="n" style={{ textAlign: "right" }}>{int(r.pannes)}</td>
                    <td className={isAct ? "n" : undefined} style={{ textAlign: al }}>{up ? eur(r.fact_interv) : lp ? eur(r.prix_annuel_ht) : r.commercial ?? "—"}</td>
                    <td className="n" style={{ textAlign: "right" }}>{up ? (r.tarif != null ? eur(r.tarif) : "—") : lp ? jour(r.date_fin) : r.echu > 0 ? eur(r.echu) : "—"}</td>
                    <td style={{ fontSize: 12, color: lc }}>{ls}</td>
                  </tr>); })}
                {rows.length === 0 && <tr style={{ cursor: "default" }}><td colSpan={6} style={{ color: "#71706B" }}>Aucun compte ne correspond à cette vue{data.q ? " et à cette recherche" : ""}.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "12px 20px", marginTop: "auto" }}>
            <span className="n" style={{ fontSize: 12, color: "#71706B", marginRight: "auto" }}>
              {rows.length ? `${int((data.page - 1) * data.parPage + 1)} à ${int((data.page - 1) * data.parPage + rows.length)} sur ${int(data.total)} · page ${int(data.page)} / ${int(data.pages)}` : "0 compte"}</span>
            {data.page > 1 && <Link className="th-btn" href={href({ vue, site, q: data.q, page: data.page - 1 })}>Précédent</Link>}
            {data.page < data.pages && <Link className="th-btn" href={href({ vue, site, q: data.q, page: data.page + 1 })}>Suivant</Link>}
          </div>
        </section>

        <aside aria-label="Compte sélectionné" className="cl-side">
          {!s ? <span style={{ color: "#71706B", lineHeight: 1.55 }}>Aucun compte à afficher. Élargissez la recherche ou changez de vue.</span> : <>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ width: 36, height: 36, flex: "0 0 36px", borderRadius: 9, background: AV[Math.min(sel, rows.length - 1) % 8], color: "#fff", fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center" }} aria-hidden="true">{ini(s.nom)}</span>
              <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                <Link className="cl-nom" style={{ fontSize: 15 }} href={`/fiche?ref=${encodeURIComponent(s.client_ref)}`}>{s.nom}</Link>
                <span className="n" style={{ fontSize: 11.5, color: "#71706B" }}>{s.client_ref}</span></div>
            </div>
            <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "120px minmax(0,1fr)", rowGap: 10, fontSize: 13 }}>
              {attrs.map(([k, v]) => <div key={k} style={{ display: "contents" }}><dt style={{ color: "#71706B" }}>{k}</dt><dd style={{ margin: 0 }}>{v}</dd></div>)}
            </dl>

            {isAct && sk && <>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 10, background: "#FCFCFA", boxShadow: "0 0 0 .5px rgba(24,24,27,.1)" }}>
                <span style={{ fontSize: 12, color: "#71706B" }}>{done ? `Brouillon validé le ${jour(done.created_at)}` : draft != null ? "Brouillon préparé par Lise · modifiable" : "Brouillon de Lise"}</span>
                {done ? <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: "#2B2A27", whiteSpace: "pre-wrap" }}>{done.note || "Validé sans texte enregistré."}</p>
                  : draft != null ? <textarea className="th-draft" rows={12} value={draft} onChange={(e) => setDrafts((d) => ({ ...d, [s.client_ref]: e.target.value }))} aria-label={`Brouillon pour ${s.nom}`} />
                  : <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: "#3F3E3A" }}>{up
                    ? `Lise rédige la proposition Confort à partir de ${pl(s.pannes, "panne")} et de ${eur(s.fact_interv)} HT d’interventions facturées sur douze mois.`
                    : `Lise rédige le courrier de renouvellement du contrat ${s.formule ?? ""} échu le ${jour(s.date_fin)}.`}</p>}
              </div>
              {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {done ? <button className="th-btn" disabled={occupe} onClick={() => journaliser(s, sk, false)}>{occupe ? "Annulation…" : "Validé · annuler"}</button>
                  : draft != null ? <>
                    <button className="th-btn p" disabled={occupe || !draft.trim()} onClick={() => journaliser(s, sk, true)}>{occupe ? "Enregistrement…" : "Valider le brouillon"}</button>
                    <button className="th-btn" disabled={occupe} onClick={() => rediger(s)}>Réécrire</button>
                    <button className="th-btn" onClick={() => navigator.clipboard.writeText(draft)}>Copier</button>
                  </> : <button className="th-btn p" disabled={occupe} onClick={() => rediger(s)}>{occupe ? "Rédaction par Mistral…" : "Rédiger avec Lise"}</button>}
                <Link className="th-btn" href={`/fiche?ref=${encodeURIComponent(s.client_ref)}`}>Ouvrir la fiche</Link>
              </div>
              <span style={{ fontSize: 12, color: "#71706B", lineHeight: 1.5 }}>{done
                ? `Inscrit au journal${s.commercial ? `, à envoyer par ${s.commercial}` : ""}. Aucun e-mail n’est parti : l’envoi est désactivé (contacts fictifs).`
                : "Rien n’est envoyé : valider inscrit le brouillon au journal, l’envoi d’e-mail est désactivé (contacts fictifs)."}</span>
            </>}

            {!isAct && <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, borderRadius: 10, background: "#F7F9FB" }}>
              <span style={{ fontSize: 13, lineHeight: 1.55, color: "#2E4A63" }}>{s.action && done ? `Le brouillon de ${s.action === "proposition" ? "proposition" : "renouvellement"} de ce compte a été validé le ${jour(done.created_at)}.`
                : s.action === "proposition" ? `Ce compte n’a pas de contrat et a eu ${pl(s.pannes, "panne")} en douze mois. Lise peut rédiger une proposition Confort, à valider dans les actions.`
                : s.action === "renouvellement" ? `Le contrat ${s.formule ?? ""} de ce compte est échu depuis le ${jour(s.date_fin)}. Lise peut rédiger le courrier de renouvellement, à valider dans les actions.`
                : s.echu > 0 ? `${pl(s.nb_echu, "facture")} échue${s.nb_echu > 1 ? "s" : ""} pour ${eur(s.echu)} TTC. Le suivi se fait dans les impayés.`
                : "Rien n’attend de décision de votre part sur ce compte."}</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {s.action ? <Link className="th-btn p" href={href({ vue: s.action === "proposition" ? "propositions" : "renouvellements", site: "ALL", q: s.client_ref })}>Ouvrir dans les actions</Link>
                  : s.echu > 0 ? <Link className="th-btn p" href="/recouvrement">Ouvrir les impayés</Link> : null}
                <Link className="th-btn" href={`/fiche?ref=${encodeURIComponent(s.client_ref)}`}>Ouvrir la fiche</Link>
              </div>
            </div>}
          </>}
        </aside>
      </div>
    </>
  );
}
