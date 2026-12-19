"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Debtor } from "@/lib/finance";

/** Drafts a reminder with Mistral from the client's real overdue invoices, then logs it once the DAF validates. */
export default function RelanceCard({ d, cta, note }: { d: Debtor; cta: string; note: string }) {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState("");

  async function call(action: "brouillon" | "valider") {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/relance", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ client_ref: d.client_ref, action, message: msg, canal: "email" }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || res.statusText);
      if (action === "brouillon") { setMsg(j.message); setOpen(true); }
      else { setDone(`Relance enregistrée · ${j.factures} facture${j.factures > 1 ? "s" : ""}`); setOpen(false); router.refresh(); }
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  if (done) return <span style={{ fontSize: 12.5, color: "#3D6E96" }}>✓ {done}</span>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {open && <textarea className="th-draft" rows={11} value={msg} onChange={(e) => setMsg(e.target.value)} aria-label={`Brouillon de relance pour ${d.nom}`} />}
      {err && <span style={{ fontSize: 12.5, color: "#A8401F" }}>Erreur : {err}</span>}
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {open ? <>
          <button className="th-btn p" disabled={busy || !msg.trim()} onClick={() => call("valider")}>{busy ? "Enregistrement…" : "Valider"}</button>
          <button className="th-btn" onClick={() => navigator.clipboard.writeText(msg)}>Copier le texte</button>
          <button className="th-btn" onClick={() => setOpen(false)}>Fermer</button>
        </> : <button className="th-btn p" disabled={busy} onClick={() => call("brouillon")}>{busy ? "Rédaction par Mistral…" : cta}</button>}
        <span style={{ fontSize: 12, color: "#71706B" }}>{open
          ? `${d.email ? `Destinataire : ${d.email}. ` : ""}Valider l’inscrit au journal des relances ; l’envoi d’e-mail est désactivé (contacts fictifs).`
          : note}</span>
      </div>
    </div>
  );
}
