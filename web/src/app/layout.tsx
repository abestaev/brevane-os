import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Brévane OS",
  description: "Le système d'exploitation de Brévane 2.0 : trésorerie, terrain et kit camion, sur les vraies données Paris + Lyon.",
};

const NAV = [
  { href: "/", label: "Vue d'ensemble" },
  { href: "/recouvrement", label: "Trésorerie" },
  { href: "/terrain", label: "Terrain en direct" },
  { href: "/kit", label: "Kit camion" },
  { href: "/technicien", label: "App technicien" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <header className="bg-[#0f2a44] text-white">
          <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/" className="font-semibold tracking-tight text-lg">❄︎ Brévane OS</Link>
            <nav className="flex flex-wrap gap-1 text-sm">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className="rounded-md px-3 py-1.5 hover:bg-white/10">{n.label}</Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl px-4 py-6 flex-1">{children}</main>
        <footer className="mx-auto max-w-6xl px-4 py-6 text-xs text-slate-500">
          Données 100 % synthétiques du data room Brévane (Paris Sellsy/Sage + Lyon EBP), chargées dans Postgres. IA : Mistral Voxtral + Mistral Medium.
        </footer>
      </body>
    </html>
  );
}
