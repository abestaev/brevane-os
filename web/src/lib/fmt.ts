export const eur = (n: number | string | null | undefined, d = 0) =>
  n == null ? "—" : Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: d, minimumFractionDigits: d });
export const int = (n: number | string | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("fr-FR"));
export const dateFr = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString("fr-FR") : "—");
// The data room's "today": exports were taken on 1 Dec 2026.
export const AUJOURDHUI = "2026-12-01";
