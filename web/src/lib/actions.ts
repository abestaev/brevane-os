import { q } from "./db";

export type Action = { etat: string; note: string | null; created_at: string };

/** Journal of what a human decided in Brévane OS (item handled, draft validated, routine delegated). Keys look like "devis:relance:D-123". */
export async function actions(prefix: string): Promise<Record<string, Action>> {
  const rows = await q<Action & { cle: string }>(
    `select cle, etat, note, created_at::text from app_actions where cle like $1`, [prefix.replace(/[%_]/g, "") + "%"]);
  return Object.fromEntries(rows.map(({ cle, ...a }) => [cle, a]));
}
