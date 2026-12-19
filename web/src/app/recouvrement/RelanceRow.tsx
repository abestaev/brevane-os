"use client";
import { useState } from "react";
import type { ClientDu } from "@/lib/recouvrement";

const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default function RelanceRow({ r }: { r: ClientDu }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState<string | null>(r.derniere_relance ? "déjà relancé" : null);

  async function call(action: "brouillon" | "valider") {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/relance", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_ref: r.client_ref, action, message: msg, canal: "email" }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      if (action === "brouillon") { setMsg(j.message); setOpen(true); }
      else { setDone(`relancé · ${j.factures} factures`); setOpen(false); }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <>
      <tr className="border-t border-slate-100 align-top">
        <td className="px-4 py-2"><div className="font-medium">{r.nom}</div>
          <div className="text-xs text-slate-400">{r.client_ref}{r.enseigne ? ` · ${r.enseigne}` : ""} · {r.nb} fact.</div></td>
        <td className="px-2 py-2">{r.site === "Vénissieux" ? "Lyon" : "Paris"}</td>
        <td className="px-2 py-2 text-right num font-medium">{eur(r.du_ttc)}</td>
        <td className={`px-2 py-2 text-right num ${r.retard_max > 90 ? "text-red-700 font-medium" : ""}`}>{r.retard_max} j</td>
        <td className="px-2 py-2 text-right num">{r.relances}</td>
        <td className="px-4 py-2 text-right whitespace-nowrap">
          {done && !open ? <span className="text-xs text-emerald-700 mr-2">✓ {done}</span> : null}
          <button onClick={() => (open ? setOpen(false) : call("brouillon"))} disabled={busy}
            className="rounded-md bg-[#0f2a44] text-white px-3 py-1.5 text-xs disabled:opacity-50">
            {busy && !open ? "Rédaction…" : open ? "Fermer" : "Préparer la relance"}</button>
        </td>
      </tr>
      {(open || err) && (
        <tr><td colSpan={6} className="px-4 pb-4">
          {err && <div className="text-sm text-red-700 mb-2">Erreur : {err}</div>}
          {open && <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
            <div className="text-xs text-slate-500 mb-1">Brouillon rédigé par Mistral à partir des factures réelles. Modifiable avant validation.
              {r.email ? ` Destinataire : ${r.email}` : r.telephone ? ` Téléphone : ${r.telephone}` : ""}</div>
            <textarea value={msg} onChange={(e) => setMsg(e.target.value)} rows={12} className="w-full rounded-md border border-slate-200 bg-white p-2 text-sm font-mono" />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <button onClick={() => call("valider")} disabled={busy} className="rounded-md bg-emerald-700 text-white px-3 py-1.5 text-sm disabled:opacity-50">
                {busy ? "Enregistrement…" : "✓ Valider la relance (journal + compteur)"}</button>
              <button onClick={() => navigator.clipboard.writeText(msg)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm">Copier le texte</button>
              <span className="text-xs text-slate-500">Envoi d&apos;e-mail désactivé : les contacts du jeu de données sont fictifs.</span>
            </div>
          </div>}
        </td></tr>)}
    </>
  );
}
