import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Demo · Brévane OS",
  description: "The 36-second demo: the technician talks, the invoice builds itself and reaches the office live.",
};

// /demo : la vidéo seule, plein écran, par-dessus le back-office (même fond papier que la vidéo).
// Anglais par défaut, français avec /demo?lang=fr. Tournée sur la prod le 19/12/2026 : vrais écrans, vraie facture APP-F-000005.
export default async function Page({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const lang = (await searchParams).lang === "fr" ? "fr" : "en";
  return (
    <div
      lang={lang}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483647,
        background: "#F1F0EC",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <video
        key={lang}
        src={`/demo/brevane-os-demo-${lang}.mp4`}
        poster={`/demo/poster-${lang}.jpg`}
        autoPlay
        muted
        loop
        playsInline
        controls
        preload="auto"
        aria-label={lang === "fr" ? "Démo Brévane OS en 36 secondes" : "Brévane OS demo in 36 seconds"}
        style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", background: "#F1F0EC" }}
      />
    </div>
  );
}
