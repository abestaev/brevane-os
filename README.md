# Brévane OS — Brévane 2.0

> **Pitch :** le technicien dicte son intervention en français, Brévane facture le jour même et envoie le devis. La DAF récupère l'argent déjà gagné en un clic, et chaque camion reçoit enfin les pièces qui lui manquent. Le tout sur les vraies données Paris + Lyon, sans embaucher personne.

| | |
|---|---|
| **Équipe** | **Thermos** |
| **Builders** | [abestaev](https://github.com/abestaev) · [ybelatar](https://github.com/ybelatar) |
| **App en ligne (1 clic, sans login)** | **https://brevane-os-three.vercel.app** |
| **App technicien (web)** | https://brevane-os-three.vercel.app/technicien · APK Android : https://brevane-os-three.vercel.app/brevane-tech.apk |
| **App commerciale (web)** | https://brevane-os-three.vercel.app/devis · APK Android : https://brevane-os-three.vercel.app/brevane-devis.apk |
| **Démo** | Parcours interactif en ligne, pas à pas : [section 3](#3-tester-en-60-secondes) |
| **Schéma d'orchestration IA** | [Section 5](#5-schéma-dorchestration-ia) ci-dessous |

> **Accès juges :** aucun login. Ouvrez l'URL, tout tourne en direct sur Postgres (données Brévane) + Mistral.

### Critères du jury : où le vérifier

| Critère | Ce qu'il faut ouvrir |
|---|---|
| **Démo, clarté et preuve en direct** | L'app en ligne, sans login. Chaque page est rendue à la demande (`force-dynamic`) par des requêtes SQL sur Paris (Sage) et Lyon (EBP) unifiés (`scripts/ingest.py`). Mistral est appelé à chaque dictée et à chaque brouillon (`web/src/lib/mistral.ts`). Parcours en 60 s : section 3. |
| **Valeur business réelle** | 1,9 M€ de créances échues priorisées (`/recouvrement`), facturation le jour même au lieu du papier de Lyon, kit camion sous le plafond de 10 k€ de l'administratrice (`/kit`). Aucune embauche, aucun licenciement. Chiffrage : section 4. |
| **Créativité et vision** | Le technicien dicte dans son camion, en français, et la facture se construit (Voxtral + Mistral Medium). Un agent par département prépare, l'humain valide. Le commercial dicte son devis sur le téléphone. |
| **Workflow IA et architecture** | Schéma en section 5. Les prix ne viennent jamais du modèle : grille et contrats en code (`web/src/lib/tarifs.ts`). Chaque validation humaine est journalisée en base (`app_actions`). |

---

## 1. Le problème, et pour qui

- **Utilisateurs :** le technicien frigoriste (45 ans, pas d'anglais, un téléphone), la DAF sous procédure de sauvegarde, la logistique.
- **Ce que les données montrent** (`analysis/leaks.py`, 24 mois, Paris + Lyon recoupés) :
  - **Lyon ne facture jamais 27 %** de ses interventions facturables (Paris : 2,7 %). La PDG dit pourtant : *« je suis sûre qu'on facture tout »*. Le papier facture à J+15, et la règle des 6 semaines efface le reste.
  - **1,9 M€ de créances échues**, dont 873 k€ depuis plus de 90 jours. 734 factures échues n'ont jamais été relancées, avec une seule personne au recouvrement pour 2 sites.
  - **23 % des dépannages finissent en « pièce à commander »**, alors que le kit camion date de 2019. 4 266 pièces ont manqué en 12 mois.
  - Les devis envoyés en 2 jours sont acceptés à **42 %**, contre 24 % au-delà de 20 jours. Seuls 17 % partent en 2 jours.
  - Le directeur de Lyon : *« deux fois moins de retours chez le client qu'à Paris »*. Les données : 21 % des deux côtés.
- **Pourquoi pas un dashboard de plus :** la PDG le dit, *« je ne veux pas d'un outil que personne n'ouvre »*. Chaque rôle a donc une seule action à faire, et l'IA fait le reste.

## 2. Ce qu'on a construit

1. **Trésorerie d'abord** (`/recouvrement`) : factures Sage + EBP unifiées, clients classés par montant × ancienneté, enseignes regroupées. Mistral rédige la relance à partir des vraies factures. La validation l'enregistre au journal et incrémente le compteur de relances en base.
2. **Le technicien dicte, Brévane facture** (app Android + web) : il voit sa tournée du 1er au 5 déc. (urgence, contrat, pièce attendue, itinéraire Google Maps), puis dicte son compte rendu.
   - **Voxtral** transcrit le français parlé.
   - **Mistral Medium** extrait seulement les pièces (catalogue de la marque de l'équipement) et la durée.
   - **Les prix sont calculés par les règles Brévane**, jamais par l'IA : grille 2026 Paris/Lyon, Essentiel/Confort/Premium, retour jamais refacturé, demi-heure entamée.
   - La garantie fabricant est détectée automatiquement. Un tap → facture et devis en base, visibles dans `/terrain?tab=live` (Interventions → Terrain en direct).
3. **Kit camion 2027** (`/kit`) : chaque camion reçoit les pièces dont son technicien a manqué. L'allocation est optimisée sous le plafond de 10 k€ fixé par l'administratrice : **981 retours évités par an et 1 700 h de technicien libérées.**
4. **Un agent par département** (barre latérale) : Finance · Octave, Clients · Lise, Interventions · Gaspard, Équipes · Maud, Messages · Elie. Chaque page s'ouvre sur **À décider**, **À valider** et **Confié aux agents**. Mistral Medium rédige les brouillons à partir des lignes réelles de la base : relances, propositions de contrat, envoi et relance des devis, notes au planning, réponses aux courriels des boîtes communes. Rien ne part sans validation humaine, et chaque validation est journalisée.
5. **Brévane Devis, l'app du commercial** (APK + web `/devis`) : il dicte un devis, l'app reconnaît le client cité et prépare le devis. Les prix suivent la grille 2026, le forfait annuel n'est pas modifiable.

## 3. Tester en 60 secondes

1. Ouvrez https://brevane-os-three.vercel.app/technicien → **Mathieu Chevalier** → **Le Saigon Bis 8** → **Écrire plutôt** (ou micro).
   Texte à taper : *« J'ai posé l'électrovanne reçue, une heure sur place. Le compresseur fait un bruit anormal, il faut un devis pour le changer. »*
2. Observez la facture : **contrat Essentiel**, donc déplacement et main-d'œuvre du retour inclus, pièce facturée au prix catalogue. Le devis « Réparation lourde » arrive en plus. Validez.
3. Ouvrez https://brevane-os-three.vercel.app/terrain?tab=live (Interventions → **Terrain en direct**) : la facture et le devis sont là, avec la dictée. Puis `/recouvrement` → **Préparer la relance** sur le premier client.
4. Ouvrez `/messages` ou `/clients` : chaque brouillon d'agent est rédigé à la demande par Mistral, à partir du courriel ou du compte réel. Rien n'est envoyé sans validation.

## 4. Valeur business

| Levier | Effet | Source |
|---|---|---|
| Facturation J+0 à Lyon (fin du papier) | ~226 k€/an d'interventions qui ne sont plus perdues | `analysis/leaks.py` |
| Relances priorisées + rédigées par l'IA | 1,9 M€ échus à encaisser, la trésorerie dont la sauvegarde a besoin au S1 | `/recouvrement` |
| Devis en < 2 jours | +18 pts de taux d'acceptation | `analysis/leaks.py` |
| Kit par camion (≤ 10 k€) | 981 retours/an évités, 1 700 h libérées | `/kit` |

Le tout sans embauche ni licenciement, et sous le plafond de 10 k€ d'investissement. Le modèle se généralise à toute PME de service terrain : intervention → facture → encaissement.

### Coût de l'infrastructure en production

Estimation au volume réel de Brévane, en moyenne mensuelle sur les 24 mois de la data room : 2 300 interventions, 200 devis et 525 courriels clients par mois.

| Poste | Hypothèse | Coût mensuel estimé |
|---|---|---|
| Vercel Pro (back-office, API, apps web, APK) | 1 siège développeur ; le trafic tient dans le crédit d'usage inclus de 20 $ | 20 $ |
| Neon Postgres (offre Launch) | Base de 28 Mo ; 66 à 132 CU-h de calcul (heures ouvrées, mise en veille après 5 min) à 0,106 $/CU-h | 7 à 15 $ |
| Mistral · transcription | ~4 000 min de dictée (1,5 min par intervention, plus les devis) à 0,0035 $/min | ~14 $ |
| Mistral · LLM | ~10 M tokens en entrée, ~1,5 M en sortie : factures, devis, relances, courriels, agents | ~11 $ |
| Géocodage et navigation | api-adresse.data.gouv.fr (gratuit, une fois à l'import) ; liens Google Maps sans clé d'API | 0 $ |
| **Total** | | **52 à 60 $/mois, moins de 90 $ avec une marge ×2 sur l'IA** |

Soit 700 à 1 000 $ par an, moins de 0,5 % des ~226 k€ récupérés chaque année sur la seule facturation de Lyon. Une dictée de technicien (transcription + extraction) coûte moins d'un centime.

La démo du hackathon tient dans les offres gratuites de Vercel (Hobby) et de Neon (Free) ; seul Mistral est facturé à l'usage. En production, il faut Vercel Pro : l'offre Hobby est réservée à un usage personnel et non commercial.

*Prix publics relevés le 19/12/2026, en USD hors taxes. Les modèles appelés aujourd'hui (`mistral-medium-latest`, `voxtral-mini-latest`) sont dépréciés et seront retirés le 30/04/2027. Le calcul applique donc le tarif de leurs successeurs, à adopter avant cette date : Mistral Large 4 (0,70 $ / 2,10 $ par million de tokens en entrée / sortie) et Voxtral Mini Transcribe 3.*

## 5. Schéma d'orchestration IA

```mermaid
flowchart TB
    subgraph D["1 · Diagnostic des données"]
        direction LR
        RAW[("Data room Brévane<br/>20 CSV/JSONL FR<br/>+ 28 mémos/entretiens")] --> AN["Claude Code · pandas<br/>analysis/leaks.py<br/>interventions × factures × contrats × devis"]
        RAW --> AU["Codex · audit chiffré en parallèle<br/>rapprochement des 41 324 factures<br/>(repo ybelatar/thermos)"]
        AN --> V{{"Vérification humaine<br/>bug NaN corrigé,<br/>faux positifs pièces écartés"}}
        AU --> V
        V --> PICK["Choix : trésorerie,<br/>facture vocale, kit camion"]
    end
    subgraph B["2 · Design et build en parallèle"]
        direction LR
        CD["Claude Design<br/>maquettes Calme :<br/>5 départements, 1 agent chacun"] --> A1["Claude Code (principal)<br/>ingestion Postgres + API Next.js<br/>+ 7 planches Calme"]
        SPEC["Contrat d'API figé<br/>(5 endpoints)"] --> A1
        SPEC --> A2["Sous-agent Claude<br/>app technicien Expo + APK Android"]
        SPEC --> A3["Claude Code<br/>app commerciale Expo + APK Android"]
    end
    subgraph Q["3 · Vérification et déploiement"]
        direction LR
        QA{{"QA : curl de chaque endpoint<br/>+ parcours complet dans le navigateur<br/>sur l'URL de prod"}} --> DEP["Vercel (prod) + APK"]
    end
    subgraph R["4 · En production"]
        direction LR
        TECH(["Technicien (voix FR)"]) --> VOX["Mistral Voxtral<br/>transcription"]
        VOX --> MED["Mistral Medium<br/>extraction JSON pièces/durée"]
        MED --> RULES["Règles Brévane en code<br/>grille 2026 + contrats + garanties"]
        RULES --> PG[("Neon Postgres<br/>Paris + Lyon unifiés")]
        DAF(["DAF"]) --> REL["Mistral Medium<br/>relance depuis vraies factures"] --> PG
        AG["Agents Octave · Lise · Maud · Elie<br/>Mistral Medium rédige<br/>depuis les lignes réelles"] --> HUM{{"Validation humaine<br/>journal app_actions"}} --> PG
    end
    D --> B --> Q --> R

    classDef build fill:#EEF2FF,stroke:#6366F1,color:#1E1B4B
    classDef mistral fill:#FFF1E6,stroke:#EA7A1A,color:#431407
    classDef human fill:#ECFDF3,stroke:#16A34A,color:#052E16
    classDef data fill:#F4F4F5,stroke:#71717A,color:#18181B
    classDef code fill:#F0F9FF,stroke:#0284C7,color:#082F49
    class AN,AU,CD,A1,A2,A3 build
    class VOX,MED,REL,AG mistral
    class V,QA,HUM,TECH,DAF,PICK human
    class RAW,PG data
    class RULES,SPEC,DEP code
    style D fill:#FAFAFA,stroke:#A1A1AA,color:#18181B
    style B fill:#FAFAFA,stroke:#A1A1AA,color:#18181B
    style Q fill:#FAFAFA,stroke:#A1A1AA,color:#18181B
    style R fill:#FAFAFA,stroke:#A1A1AA,color:#18181B
```

*Couleurs : violet = agents de code (Claude, Codex) · orange = Mistral en production · vert = humain (décision, vérification) · bleu = règles et infra en code · gris = données Brévane.*

- **Modèles et rôles :** Claude (Opus) pour l'analyse, l'architecture et le code. Un sous-agent Claude a construit l'app technicien en parallèle sur un contrat d'API figé. Claude Design a servi aux maquettes Calme (un agent par département), Codex à un audit chiffré indépendant. Mistral Voxtral (STT français) et Mistral Medium (extraction JSON, brouillons des agents) tournent en production.
- **Garde-fous :** le LLM n'invente jamais un prix. Il choisit des refs dans une liste fermée, et les montants viennent du code (`web/src/lib/tarifs.ts`). Les chiffres affichés sont des requêtes SQL en direct.
- **Vérification :** chaque chiffre du diagnostic a été recoupé (un bug de NaN gonflait la surfacturation, une piste « pièces non facturées » à 1,2 M€ s'est révélée fausse à 24 k€ et a été écartée). Chaque endpoint a été testé en prod, puis le parcours complet a été déroulé dans le navigateur.

## 6. Architecture et crédits

- **Infra :** Next.js 16 (App Router) sur Vercel + Neon Postgres (eu-central) · app Expo / React Native (APK Android + export web servi sous `/tech`).
- **APIs externes :** Mistral (Voxtral, Medium) · api-adresse.data.gouv.fr (géocodage des clients de la tournée) · Google Maps (navigation).
- **Repo :** `scripts/ingest.py` (chargement Paris/Lyon) · `analysis/leaks.py` (diagnostic) · `web/` (API + back-office) · `mobile/` (app technicien).
- Brief original du hackathon : [`docs/00-hackathon-brief.md`](docs/00-hackathon-brief.md). Données 100 % synthétiques.
