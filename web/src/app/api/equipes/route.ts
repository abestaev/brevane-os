import { json, fail, options } from "@/lib/http";
import { chatText } from "@/lib/mistral";
import { loadEquipes } from "@/lib/equipes";

export const OPTIONS = options;
export const maxDuration = 60;

// POST { id } : Mistral drafts the note to the dispatcher for one rebalancing proposal, from the real planning and dispatch rows.
export async function POST(req: Request) {
  try {
    const b = await req.json();
    const eq = await loadEquipes();
    const v = eq.scopes.ALL.val.find((x) => x.id === b.id);
    if (!v) return json({ error: "Proposition introuvable" }, 404);
    const message = await chatText(
      `Tu es Maud, l'agent Équipes de Brévane Froid & Cuisine (maintenance de froid commercial et de cuisines professionnelles).
Tu rédiges une note interne au planificateur de l'agence pour rééquilibrer les visites d'une journée. Français, vouvoiement, 120 mots maximum, concret.
Utilise uniquement les noms, niveaux et nombres de visites fournis : n'invente ni client, ni horaire, ni visite.
Propose de transférer des visites des techniciens chargés vers des techniciens présents sans visite, en tenant compte du métier (frigoriste ou cuisine) et du niveau.
Ne propose jamais d'embauche, de licenciement, d'intérim ni d'heures supplémentaires. C'est le planificateur qui décide. Signe "Maud — Équipes". Pas de markdown gras.`,
      `Agence : ${v.ville}. Journée : ${v.date}.\nTechniciens chargés (3 visites ou plus) :\n${v.charges.map((c) => `- ${c}`).join("\n")}\nTechniciens présents sans visite :\n${v.libres.map((c) => `- ${c}`).join("\n")}`);
    return json({ message });
  } catch (e) { return fail(e); }
}
