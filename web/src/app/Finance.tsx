"use client";
import Link from "next/link";
import { useState } from "react";
import type { Finance as Fin, ScopeKey } from "@/lib/finance";
import { eur, int } from "@/lib/fmt";
import RelanceCard from "./RelanceCard";

type Tab = "dec" | "val" | "rt" | "dash" | "rec";
type Props = {
  fin: Fin;
  leaks: { contrats: { n: number; eur: number }; devis: { n: number; ht: number } };
  app: { f: number; d: number; ht: number };
  kit: { spent: number; evitees: number; total: number; nbRefs: number; vans: number; plafond: number; gain: number };
};

const AGE_C = ["#A8C3DA", "#CFD6D8", "#E7C48E", "#DC9A52", "#C86F36", "#A8401F"];
const AGE_L = ["Non échu", "0 à 30 jours", "31 à 60 jours", "61 à 90 jours", "91 à 180 jours", "Plus de 180 jours"];
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const SITES: [ScopeKey, string][] = [["ALL", "Consolidé"], ["IDF", "Paris"], ["LYO", "Lyon"]];
const pct = (x: number) => x.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " %";
const line = ".5px solid rgba(24,24,27,.1)";
const H2 = ({ children }: { children: React.ReactNode }) => <h2 style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>{children}</h2>;

export default function Finance({ fin, leaks, app, kit }: Props) {
  const [site, setSite] = useState<ScopeKey>("ALL");
  const [tab, setTab] = useState<Tab>("dec");
  const [sel, setSel] = useState<string | null>(null);
  const d = fin.scopes[site];
  const nDec = 1 + (d.bloque ? 1 : 0), nVal = d.aRelancer.length, nAct = nDec + nVal;
  const isData = tab === "dash" || tab === "rec";
  const go = (t: Tab) => { setTab(t); setSel(null); };

  const routines = [
    { id: "rel", t: "Rédiger les relances d’impayés", scope: `${int(fin.rel.n)} relance${fin.rel.n > 1 ? "s" : ""} validée${fin.rel.n > 1 ? "s" : ""} · ${eur(fin.rel.montant)}`,
      how: "À partir des factures échues du client, Mistral Medium rédige une relance dont le ton suit le retard et le nombre de relances déjà faites. Rien n’est enregistré sans votre validation.",
      why: `Une seule personne gère le recouvrement des deux agences. ${int(d.zeroNb)} factures échues depuis plus de 30 jours n’ont jamais été relancées (${d.label}).`,
      src: "factures · relances · Mistral Medium", href: "/recouvrement", cta: "Ouvrir les impayés" },
    { id: "fac", t: "Facturer le jour de l’intervention", scope: `${int(app.f)} facture${app.f > 1 ? "s" : ""} · ${int(app.d)} devis dictés · ${eur(app.ht)} HT`,
      how: "Le technicien dicte son compte rendu. Voxtral transcrit, Mistral Medium extrait les pièces et la durée ; les prix viennent de la grille 2026 et du contrat du client, jamais de l’IA.",
      why: "Avec l’appli, Paris facture à J+1. Avec le papier, Lyon facture à J+15, et la règle des 6 semaines efface le reste.",
      src: "planif · contrats · catalogue · app_factures · app_devis", href: "/terrain?tab=live", cta: "Voir le terrain en direct" },
    { id: "kit", t: "Recharger les camions", scope: `${int(kit.evitees)} retours évités par an · ${eur(kit.spent)}`,
      how: "Chaque camion reçoit les pièces dont son technicien a manqué sur 12 mois, classées par retours évités par euro investi.",
      why: `Le kit date de 2019. ${int(kit.total)} pièces ont manqué au camion en 12 mois, et chaque retour chez le client n’est jamais refacturé.`,
      src: "kit_tech · catalogue · stock_vehicules", href: "/kit", cta: "Ouvrir le kit camion" },
  ];
  const cur = tab === "rt" ? routines.find((r) => r.id === sel) : undefined;

  const heads: Record<string, [string, string]> = {
    dec: ["À décider", `${nDec > 1 ? "Deux sujets demandent" : "Un sujet demande"} votre jugement. Le reste, Octave le prépare.`],
    val: ["À valider", nVal > 0 ? "Octave rédige ces relances à partir des factures réelles. Elles sont enregistrées quand vous les validez."
      : "Rien à valider : chaque compte échu depuis plus de 30 jours a déjà été relancé."],
    rt: ["Confié aux agents", "Ce que les agents font déjà, sur les données des deux agences."],
  };
  const actTabs: [Tab, string, string, boolean][] = [["dec", "À décider", String(nDec), nDec > 0], ["val", "À valider", String(nVal), nVal > 0], ["rt", "Confié aux agents", String(routines.length), false]];

  // Billed vs collected, in the same geometry as the mock-up (760×210 viewBox).
  const mx = Math.max(1, ...d.months.flatMap((m) => [m.f, m.e])), k = 165 / mx, thr = site === "ALL" ? 150000 : 100000;
  const bars = d.months.map((m, i) => { const x = 8 + i * 62; return { x, tx: x + 19, m: MOIS[Number(m.ym.slice(5)) - 1], y: 180 - m.f * k, h: m.f * k, ey: 180 - m.e * k - 1.5, fill: m.f - m.e > thr ? "#E7B57A" : "#DCDBD5" }; });
  const kpi: [string, string, string, string][] = [
    ["Encours clients", eur(d.unpaid), `${int(d.nInv)} factures`, "#18181B"],
    ["Échu", eur(d.echu), `${Math.round((100 * d.echu) / Math.max(1, d.unpaid))} % de l’encours`, "#A35A14"],
    ["Plus de 180 jours", eur(d.plus180), "risque de perte", "#A8401F"],
    ["Jamais relancé", eur(d.zeroV), `${int(d.zeroNb)} factures échues > 30 j`, "#18181B"],
  ];
  const fuites: [string, string][] = [
    ["Factures échues depuis plus de 30 jours, jamais relancées", eur(d.zeroV)],
    [`${int(leaks.contrats.n)} contrats à reconduction expresse échus, non renouvelés`, `${eur(leaks.contrats.eur)}/an`],
    [`${int(leaks.devis.n)} devis rédigés mais pas encore envoyés`, `${eur(leaks.devis.ht)} HT`],
    [`${int(kit.evitees)} retours chez le client évitables avec le bon kit`, `≈ ${eur(kit.gain)}/an`],
  ];

  return (
    <>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingLeft: 10 }}>
        <div role="tablist" aria-label="Finance" style={{ display: "flex", alignItems: "flex-end", gap: 2, flexWrap: "wrap" }}>
          {actTabs.map(([id, label, n, hot]) => (
            <button key={id} className={`th-tab${tab === id ? " on" : ""}`} role="tab" aria-selected={tab === id} onClick={() => go(id)}>{label}
              <span className="th-cnt n" style={id === "rt" ? { background: "#E3ECF4", color: "#2E4A63" } : { background: hot ? "#F4E3CF" : "#EFEEEA", color: hot ? "#8A4B12" : "#71706B" }}>{n}</span></button>))}
          <span style={{ width: 1, height: 18, background: "rgba(24,24,27,.14)", margin: "0 10px 10px" }} aria-hidden="true" />
          {([["dash", "Tableau de bord"], ["rec", "Créances"]] as [Tab, string][]).map(([id, label]) => (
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

          {tab === "dec" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {d.bloque && <div key={d.bloque.client_ref} className="th-card-dec" style={{ display: "flex", flexDirection: "column", gap: 12, padding: 18, borderRadius: 12, background: "#F6F5F1" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "#A8401F", flex: "0 0 8px" }} />
                <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>{d.bloque.nom}</span><span className="n" style={{ fontSize: 15 }}>{eur(d.bloque.du_ttc)}</span></div>
              <p style={{ margin: "0 0 0 20px", lineHeight: 1.55, color: "#3F3E3A" }}>{int(d.bloque.retard_max)} jours de retard, {d.bloque.relances_max} relances sans effet sur {d.bloque.nb} facture{d.bloque.nb > 1 ? "s" : ""}.
                Mise en demeure ou échéancier : c’est à vous de trancher. Octave rédige le courrier que vous choisirez.</p>
              <div style={{ marginLeft: 20 }}><RelanceCard d={d.bloque} cta="Rédiger la dernière relance" note="Brouillon modifiable avant validation." /></div>
              <span className="n" style={{ marginLeft: 20, fontSize: 11, color: "#A3A29C" }}>factures · relances</span>
            </div>}
            <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 18, borderRadius: 12, background: "#F6F5F1" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: "#C86F36", flex: "0 0 8px" }} />
                <span style={{ flex: 1, fontSize: 15, fontWeight: 500 }}>Kit camion 2027 : engager l’investissement ?</span><span className="n" style={{ fontSize: 15 }}>{eur(kit.spent)}</span></div>
              <p style={{ margin: "0 0 0 20px", lineHeight: 1.55, color: "#3F3E3A" }}>{int(kit.nbRefs)} références réparties dans {int(kit.vans)} camions évitent {int(kit.evitees)} retours chez le client par an, soit environ {eur(kit.gain)} de temps technicien.
                Le plan tient sous le plafond de {eur(kit.plafond)} fixé par l’administratrice judiciaire ; au-delà, il faut son accord.</p>
              <div style={{ marginLeft: 20, display: "flex", gap: 8, alignItems: "center" }}><Link className="th-btn p" href="/kit">Ouvrir le kit camion</Link>
                <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>kit_tech · catalogue · stock_vehicules</span></div>
            </div>
          </div>}

          {tab === "val" && <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 720 }}>
            {d.aRelancer.map((r) => (
              <div key={r.client_ref} style={{ display: "flex", flexDirection: "column", gap: 10, padding: 18, borderRadius: 12, boxShadow: "0 0 0 .5px rgba(24,24,27,.12)" }}>
                <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}><span style={{ fontSize: 12, color: "#71706B", flex: "0 0 auto" }}>Relance</span>
                  <span style={{ flex: 1, fontWeight: 500 }}>{r.nom}</span><span className="n">{eur(r.du_ttc)}</span></div>
                <div style={{ padding: "12px 14px", borderRadius: 8, background: "#F6F5F1", fontSize: 13, lineHeight: 1.6, color: "#2B2A27" }}>
                  {r.nb} facture{r.nb > 1 ? "s" : ""} échue{r.nb > 1 ? "s" : ""} pour {eur(r.du_ttc)} TTC, la plus ancienne depuis {int(r.retard_max)} jours. Aucune relance envoyée à ce jour ({r.site === "Vénissieux" ? "Lyon, EBP" : "Paris, Sage"}).</div>
                <RelanceCard d={r} cta="Rédiger la relance" note="Premier courriel, rédigé à partir des factures du client." />
              </div>))}
            <Link className="th-btn" href="/recouvrement" style={{ alignSelf: "flex-start" }}>Voir les {int(d.nDebiteurs)} comptes échus</Link>
          </div>}

          {tab === "rt" && <div style={{ display: "flex", flexDirection: "column", gap: 2, maxWidth: 720 }}>
            {routines.map((r) => (
              <button key={r.id} className="th-row" aria-pressed={sel === r.id} onClick={() => setSel(sel === r.id ? null : r.id)} style={{ background: sel === r.id ? "#F1F0EC" : undefined }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontWeight: 500 }}>{r.t}</span><span style={{ fontSize: 12.5, color: "#71706B" }}>{r.scope}</span></span>
                <span style={{ fontSize: 12, color: "#3D6E96" }}>En service</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#A3A29C" strokeWidth="2" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
              </button>))}
          </div>}

          {tab === "dash" && <div style={{ display: "flex", flexDirection: "column", gap: 32 }}>
            <div style={{ display: "flex", flexWrap: "wrap", rowGap: 18 }}>
              {kpi.map(([l, v, s, c]) => (
                <div key={l} style={{ flex: "1 1 140px", padding: "0 20px 0 0", marginRight: 20, borderRight: line, display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 12, color: "#71706B" }}>{l}</span><span className="n" style={{ fontSize: 21, fontWeight: 500, color: c }}>{v}</span><span style={{ fontSize: 11.5, color: "#A3A29C" }}>{s}</span></div>))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><H2>Facturé et encaissé · 12 mois · TTC · {d.label}</H2>
                <span style={{ fontSize: 12, color: "#71706B", display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                  <span><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: "#DCDBD5" }} /> Facturé</span>
                  <span><i style={{ display: "inline-block", width: 10, height: 3, background: "#3D6E96", verticalAlign: 3 }} /> Encaissé</span>
                  <span><i style={{ display: "inline-block", width: 9, height: 9, borderRadius: 2, background: "#E7B57A" }} /> Facturé bien au-delà de l’encaissé</span></span></div>
              <svg viewBox="0 0 760 210" style={{ width: "100%", height: "auto" }} role="img" aria-label={`Facturé et encaissé par mois, de ${bars[0].m} à ${bars[11].m}`}>
                <line x1="0" y1="180" x2="760" y2="180" stroke="rgba(24,24,27,.12)" />
                {bars.map((b, i) => (<g key={i}><title>{`${b.m} : facturé ${eur(d.months[i].f)}, encaissé ${eur(d.months[i].e)}`}</title>
                  <rect x={b.x} y={b.y} width="38" height={b.h} rx="3" fill={b.fill} /><rect x={b.x} y={b.ey} width="38" height="3" rx="1.5" fill="#3D6E96" />
                  <text x={b.tx} y="199" fill="#71706B" fontSize="11" textAnchor="middle">{b.m}</text></g>))}
              </svg>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 40 }}>
              <div style={{ flex: "3 1 340px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                <H2>Débiteurs les plus exposés</H2>
                <table className="th-t"><thead><tr><th scope="col" style={{ width: "52%", paddingLeft: 0 }}>Client</th><th scope="col" style={{ width: "24%", textAlign: "right" }}>Échu TTC</th><th scope="col" style={{ width: "24%", textAlign: "right" }}>Retard</th></tr></thead>
                  <tbody>{d.top.map((r) => (<tr key={r.client_ref}><th scope="row" style={{ paddingLeft: 0 }}>{r.nom}</th><td className="n" style={{ textAlign: "right" }}>{eur(r.du_ttc)}</td>
                    <td className="n" style={{ textAlign: "right", color: r.retard_max > 180 ? "#A8401F" : "#18181B" }}>{int(r.retard_max)} j</td></tr>))}</tbody></table>
              </div>
              <div style={{ flex: "2 1 260px", minWidth: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                <H2>Fuites mesurées dans les données</H2>
                {fuites.map(([t, v]) => (<div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "10px 0", borderBottom: ".5px solid rgba(24,24,27,.08)" }}>
                  <span style={{ lineHeight: 1.4 }}>{t}</span><span className="n" style={{ whiteSpace: "nowrap" }}>{v}</span></div>))}
              </div>
            </div>
          </div>}

          {tab === "rec" && <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 760 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}><H2>Créances par ancienneté · {d.label}</H2><span style={{ fontSize: 12, color: "#71706B" }}>TTC, au 01/12/2026</span></div>
            <table className="th-t"><thead><tr><th scope="col" style={{ width: "34%", paddingLeft: 0 }}>Ancienneté</th><th scope="col" style={{ width: "22%", textAlign: "right" }}>Montant</th><th scope="col" style={{ width: "18%", textAlign: "right" }}>Factures</th><th scope="col" style={{ width: "26%" }}>Part de l’encours</th></tr></thead>
              <tbody>{d.aging.map((a, i) => { const w = pct((100 * a.v) / Math.max(1, d.unpaid)); return (
                <tr key={i}><th scope="row" style={{ paddingLeft: 0 }}><span style={{ display: "flex", alignItems: "center", gap: 8 }}><i style={{ width: 8, height: 8, borderRadius: 2, background: AGE_C[i] }} />{AGE_L[i]}</span></th>
                  <td className="n" style={{ textAlign: "right" }}>{eur(a.v)}</td><td className="n" style={{ textAlign: "right" }}>{int(a.nb)}</td>
                  <td><span style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ flex: 1, height: 4, borderRadius: 2, background: "#EFEEEA", overflow: "hidden" }}><i style={{ display: "block", height: 4, width: `${(100 * a.v) / Math.max(1, d.unpaid)}%`, background: AGE_C[i] }} /></span>
                    <span className="n" style={{ fontSize: 12, color: "#71706B", width: 48, textAlign: "right" }}>{w}</span></span></td></tr>); })}</tbody>
              <tfoot><tr><th scope="row" style={{ paddingLeft: 0, fontWeight: 500 }}>Total</th><td className="n" style={{ textAlign: "right", fontWeight: 500 }}>{eur(d.unpaid)}</td><td className="n" style={{ textAlign: "right", fontWeight: 500 }}>{int(d.nInv)}</td><td /></tr></tfoot></table>
            <span style={{ fontSize: 12.5, color: "#71706B" }}>{int(d.zeroNb)} factures échues depuis plus de 30 jours, pour {eur(d.zeroV)}, n’ont reçu aucune relance.</span>
            <Link className="th-btn" href="/recouvrement" style={{ alignSelf: "flex-start" }}>Suivre les relances</Link>
          </div>}
        </section>

        <aside aria-label="Octave" className="th-oct" style={{ flex: "1 1 320px", padding: "28px 26px", display: "flex", flexDirection: "column", gap: 18, boxSizing: "border-box", background: "#FAFAF8" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ width: 34, height: 34, borderRadius: "50%", background: "conic-gradient(from 210deg,#6E9BC3,#ECEBE6,#D4862F,#6E9BC3)", display: "flex", alignItems: "center", justifyContent: "center" }}><i style={{ width: 12, height: 12, borderRadius: "50%", background: "#18181B", boxShadow: "0 0 0 3px #FAFAF8" }} /></span>
            <div style={{ display: "flex", flexDirection: "column" }}><span style={{ fontWeight: 500 }}>Octave</span><span style={{ fontSize: 12, color: "#71706B" }}>Finance · cite toujours ses sources</span></div>
          </div>
          {cur ? <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.35 }}>{cur.t}</span>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Ce que je fais</span><span style={{ lineHeight: 1.55 }}>{cur.how}</span></div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><span style={{ fontSize: 12, color: "#71706B" }}>Pourquoi</span><span style={{ lineHeight: 1.55, color: "#3F3E3A" }}>{cur.why}</span></div>
            <span className="n" style={{ fontSize: 11, color: "#A3A29C" }}>{cur.src}</span>
            <div style={{ display: "flex", gap: 8 }}><Link className="th-btn p" href={cur.href}>{cur.cta}</Link><button className="th-btn" onClick={() => setSel(null)}>Fermer</button></div>
            <span style={{ fontSize: 12, color: "#71706B", lineHeight: 1.5 }}>Je vous montre toujours le brouillon avant qu’il soit enregistré.</span>
          </div> : <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, lineHeight: 1.6, color: "#3F3E3A" }}>{isData
              ? "Vous êtes dans les données. Tout est consultable ici, mais rien n’y est à faire : ce qui demande une action reste dans les onglets de gauche."
              : `J’ai rapproché ${int(fin.scopes.ALL.nFact)} factures Sage (Paris) et EBP (Lyon) pour ${int(fin.nClients)} clients des deux agences. Je rédige les relances et je fais le répétitif ; vous gardez les décisions et la validation.`}</p>
            {isData && <button className="th-btn p" onClick={() => go("dec")} style={{ alignSelf: "flex-start" }}>Revenir à ce qui vous attend · {nAct}</button>}
          </div>}
          <div style={{ marginTop: "auto", paddingTop: 16, borderTop: line, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 12, color: "#71706B" }}>Relancé depuis Thermos</span><span className="n" style={{ fontSize: 20 }}>{eur(fin.rel.montant)}</span>
            <span style={{ fontSize: 12, color: "#A3A29C" }}>{int(fin.rel.n)} relance{fin.rel.n > 1 ? "s" : ""} validée{fin.rel.n > 1 ? "s" : ""} au journal.</span></div>
        </aside>
      </div>
    </>
  );
}
