export default function Page() {
  return (
    <div className="grid md:grid-cols-[1fr_400px] gap-8 items-start">
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">L&apos;app du technicien : il parle, Brévane facture</h1>
        <p className="text-slate-600">Pensée pour un technicien de 45 ans qui ne parle pas anglais et n&apos;a que son téléphone. Une seule action par écran,
          des boutons géants, zéro code ERP à taper.</p>
        <ol className="space-y-3 text-sm">
          <li><b>1. Ma tournée</b> : les vraies interventions planifiées du 1er au 5 déc. (Paris et Lyon), avec l&apos;urgence, le contrat du client,
            la pièce attendue et l&apos;itinéraire de la journée dans Google Maps.</li>
          <li><b>2. Je dicte</b> : « J&apos;ai changé l&apos;électrovanne, une heure sur place, le compresseur est à remplacer ». Mistral <b>Voxtral</b> transcrit le français parlé.</li>
          <li><b>3. Brévane calcule</b> : Mistral Medium extrait les pièces (catalogue de la marque) et la durée. Les <b>prix viennent de la grille 2026 et des
            conditions du contrat</b>, jamais de l&apos;IA : déplacement inclus ou non, main d&apos;œuvre à la demi-heure, pièces offertes en Premium, retour jamais refacturé.
            Garantie fabricant détectée automatiquement.</li>
          <li><b>4. Un tap</b> : la facture part le jour même (Lyon : 15 jours aujourd&apos;hui) et le devis est prêt sans attendre l&apos;ADV.
            Les deux arrivent dans <a className="text-sky-700 underline" href="/terrain">Terrain en direct</a>.</li>
        </ol>
        <div className="flex flex-wrap gap-3 pt-2">
          <a href="/tech/index.html" target="_blank" className="rounded-lg bg-[#0f2a44] text-white px-4 py-2 text-sm">Ouvrir l&apos;app en plein écran</a>
          <a href="/brevane-tech.apk" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm">Télécharger l&apos;APK Android</a>
        </div>
        <p className="text-xs text-slate-500">Sur ordinateur, le micro du navigateur fonctionne aussi. Sinon, utilisez « Écrire plutôt » pour taper le compte rendu.</p>
      </div>
      <div className="mx-auto w-[380px] rounded-[2.5rem] border-[10px] border-slate-900 bg-slate-900 shadow-xl overflow-hidden">
        <iframe src="/tech/index.html" title="App technicien Brévane" className="w-full h-[760px] bg-white" allow="microphone" />
      </div>
    </div>
  );
}
