import { q } from "@/lib/db";
import { json, fail, options } from "@/lib/http";

export const OPTIONS = options;

// POST { cle, etat, note? } records a human decision in the journal; etat = null removes it (undo).
export async function POST(req: Request) {
  try {
    const b = await req.json();
    if (typeof b.cle !== "string" || !/^[a-z]+:[\w.:-]{1,120}$/.test(b.cle)) return json({ error: "clé invalide" }, 400);
    if (b.etat == null) { await q(`delete from app_actions where cle = $1`, [b.cle]); return json({ ok: true, etat: null }); }
    await q(`insert into app_actions(cle, etat, note) values ($1, $2, $3)
      on conflict (cle) do update set etat = excluded.etat, note = excluded.note, created_at = now()`,
      [b.cle, String(b.etat).slice(0, 40), b.note == null ? null : String(b.note).slice(0, 8000)]);
    return json({ ok: true, etat: b.etat });
  } catch (e) { return fail(e); }
}
