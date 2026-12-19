// The map is a static Leaflet page built from the 1-5 December schedule;
// embedding it keeps the sidebar and layout of the app around it.
export default function Page() {
  return (
    <iframe
      src="/carte.html"
      title="Carte des interventions"
      style={{ display: "block", width: "100%", height: "calc(100dvh - 48px)", border: 0 }}
    />
  );
}
