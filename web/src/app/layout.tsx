import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Sidebar, Frame } from "@/components/Sidebar";
import { getFinance } from "@/lib/finance";
import { q } from "@/lib/db";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Thermos · Brévane OS",
  description: "Le système d'exploitation de Brévane 2.0 : trésorerie, terrain et kit camion, sur les vraies données Paris + Lyon.",
};
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [fin, [app]] = await Promise.all([getFinance(),
    q<{ n: number; f: number }>(`select (select count(*) from app_factures)::int + (select count(*) from app_devis)::int as n, (select count(*) from app_factures)::int as f`)]);
  const all = fin.scopes.ALL;
  // What waits for the DAF: the kit decision, the blocked debtor if any, and the reminders ready to validate.
  const actions = 1 + (all.bloque ? 1 : 0) + all.aRelancer.length;
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body>
        <div className="th">
          <Sidebar badges={{ actions, impayes: all.nDebiteurs, terrain: app.n, factures: app.f }} />
          <main className="th-main"><Frame>{children}</Frame></main>
        </div>
      </body>
    </html>
  );
}
